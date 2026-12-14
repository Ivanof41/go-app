"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/db";
import { zones, sensorStock } from "@/db/schema";
import {
  MAX_SLOTS,
  TOP_ROW,
  isValidHueco,
  locationLabel,
  resolveSlot,
  slotsFor,
  type ShelfSlot,
} from "@/lib/inventario/shelves";

export type ActionState = { error?: string; success?: string } | undefined;

// --- Baldas ---

const renameRowSchema = z.object({
  zoneId: z.string().uuid("Id inválido"),
  row: z.coerce.number().int().min(0),
  label: z.string().trim().max(60, "Máximo 60 caracteres"),
});

export async function renameZoneRowAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = renameRowSchema.safeParse({
    zoneId: formData.get("zoneId"),
    row: formData.get("row"),
    label: formData.get("label"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const [zone] = await db
    .select({ rows: zones.rows, rowLabels: zones.rowLabels })
    .from(zones)
    .where(eq(zones.id, parsed.data.zoneId));
  if (!zone) return { error: "Zona inválida" };
  if (parsed.data.row >= zone.rows) return { error: "Esa balda ya no existe" };

  // Un elemento vacío ("") significa "sin nombre propio" — no se guarda null dentro
  // del array para no pelear con el tipo de columna de Drizzle (string[], no (string|null)[]).
  const labels = [...(zone.rowLabels ?? [])];
  while (labels.length <= parsed.data.row) labels.push("");
  labels[parsed.data.row] = parsed.data.label;

  await db.update(zones).set({ rowLabels: labels, updatedAt: new Date() }).where(eq(zones.id, parsed.data.zoneId));

  revalidatePath("/inventario/zonas");
  return { success: "Balda renombrada" };
}

// --- Stock ---
//
// Cada fila de sensor_stock es "N unidades de un sensor/accesorio en una casilla de un
// hueco" (zona + balda o parte de arriba + casilla). Se mantiene el nombre de tabla
// "sensor_stock" aunque también guarde accesorios — ver schema.ts.

async function loadZone(zoneId: string) {
  const [zone] = await db
    .select({ rows: zones.rows, hasTop: zones.hasTop, rowLabels: zones.rowLabels, shelfSlots: zones.shelfSlots })
    .from(zones)
    .where(eq(zones.id, zoneId));
  return zone ?? null;
}

const kindSchema = z.enum(["sensor", "accessory"]);
const slotIdSchema = z.string().regex(/^[a-z0-9]{0,12}$/, "Casilla inválida");

const additionSchema = z.object({
  kind: kindSchema,
  itemId: z.string().uuid("Selecciona un dispositivo o accesorio"),
  quantity: z.number().int().min(1, "La cantidad tiene que ser al menos 1"),
  slot: slotIdSchema.default(""),
});

const baldaSchema = z.object({
  zoneId: z.string().uuid("Selecciona una zona"),
  row: z.number().int().min(TOP_ROW),
  slots: z
    .array(
      z.object({
        id: slotIdSchema,
        label: z.string().trim().max(40, "El nombre de una casilla puede tener 40 caracteres como mucho"),
        size: z.number().min(0.2).max(10),
      }),
    )
    .min(1)
    .max(MAX_SLOTS, `Máximo ${MAX_SLOTS} casillas por balda`)
    .refine((slots) => new Set(slots.map((s) => s.id)).size === slots.length, "Casillas repetidas"),
  items: z.array(
    z.object({
      id: z.string().uuid(),
      slot: slotIdSchema,
      quantity: z.number().int().min(0, "La cantidad no puede ser negativa").nullable(),
    }),
  ),
  additions: z.array(additionSchema),
});

// Guarda de una vez todo lo editado en el modal ampliado de una balda: su división en
// casillas, en qué casilla queda cada ítem, cantidades nuevas (null = quitar) y altas.
// Si dos filas del mismo ítem acaban en la misma casilla se funden en una (un ítem
// aparece una vez por casilla), igual que un alta de algo que ya estaba ahí.
export async function saveBaldaAction(input: {
  zoneId: string;
  row: number;
  slots: ShelfSlot[];
  items: { id: string; slot: string; quantity: number | null }[];
  additions: { kind: "sensor" | "accessory"; itemId: string; quantity: number; slot: string }[];
}): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = baldaSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { zoneId, row, items, additions } = parsed.data;

  const zone = await loadZone(zoneId);
  if (!zone) return { error: "Zona inválida" };
  if (!isValidHueco(zone, row)) return { error: "Ese hueco ya no existe en esta zona" };

  // La primera casilla siempre es "" (ver shelves.ts): si se borró la que lo era, la
  // nueva primera pasa a "" y su stock la acompaña.
  const firstId = parsed.data.slots[0].id;
  const slots = parsed.data.slots.map((s, i) => ({ ...s, id: i === 0 ? "" : s.id }));
  const toSlot = (id: string) => resolveSlot(slots, id === firstId ? "" : id);

  const nextLayout = { ...(zone.shelfSlots ?? {}) };
  if (slots.length === 1 && !slots[0].label) delete nextLayout[String(row)];
  else nextLayout[String(row)] = slots;

  const changes = new Map(items.map((i) => [i.id, i]));

  await db.transaction(async (tx) => {
    await tx
      .update(zones)
      .set({ shelfSlots: Object.keys(nextLayout).length > 0 ? nextLayout : null, updatedAt: new Date() })
      .where(eq(zones.id, zoneId));

    const current = await tx
      .select()
      .from(sensorStock)
      .where(and(eq(sensorStock.zoneId, zoneId), eq(sensorStock.row, row)))
      .for("update");

    // Estado final de cada fila, fundiendo las que quedan con el mismo ítem en la misma casilla.
    const finalRows = new Map<string, { id: string; slot: string; quantity: number }>();
    const toDelete: string[] = [];
    for (const stock of current) {
      const change = changes.get(stock.id);
      const quantity = change ? change.quantity : stock.quantity;
      if (quantity === null) {
        toDelete.push(stock.id);
        continue;
      }
      const slot = toSlot(change ? change.slot : stock.slot);
      const key = `${stock.sensorId ?? stock.accessoryId}|${slot}`;
      const existing = finalRows.get(key);
      if (existing) {
        existing.quantity += quantity;
        toDelete.push(stock.id);
      } else {
        finalRows.set(key, { id: stock.id, slot, quantity });
      }
    }

    for (const id of toDelete) await tx.delete(sensorStock).where(eq(sensorStock.id, id));
    // Dos pasadas: el índice único (zona, fila, casilla, ítem) se valida sentencia por
    // sentencia, así que primero se aparca cada fila en una casilla temporal propia.
    const survivors = [...finalRows.values()];
    for (const [i, r] of survivors.entries()) {
      await tx.update(sensorStock).set({ slot: `~${i}` }).where(eq(sensorStock.id, r.id));
    }
    for (const r of survivors) {
      await tx
        .update(sensorStock)
        .set({ slot: r.slot, quantity: r.quantity, updatedAt: new Date() })
        .where(eq(sensorStock.id, r.id));
    }

    for (const addition of additions) {
      await insertOrAdd(tx, zoneId, row, toSlot(addition.slot), addition.kind, addition.itemId, addition.quantity);
    }
  });

  revalidatePath("/inventario/zonas");
  return { success: "Balda guardada" };
}

const addStockSchema = additionSchema.extend({
  zoneId: z.string().uuid("Selecciona una zona"),
  row: z.number().int().min(TOP_ROW),
});

export async function addStockAction(input: {
  kind: "sensor" | "accessory";
  itemId: string;
  zoneId: string;
  row: number;
  slot?: string;
  quantity: number;
}): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = addStockSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { kind, itemId, zoneId, row, quantity } = parsed.data;

  const zone = await loadZone(zoneId);
  if (!zone) return { error: "Zona inválida" };
  if (!isValidHueco(zone, row)) return { error: "Ese hueco ya no existe en esta zona" };
  const slot = resolveSlot(slotsFor(zone.shelfSlots, row), parsed.data.slot);

  await insertOrAdd(db, zoneId, row, slot, kind, itemId, quantity);

  revalidatePath("/inventario/zonas");
  return { success: `Stock agregado en ${locationLabel(zone, row, slot)}` };
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertOrAdd(
  executor: Executor,
  zoneId: string,
  row: number,
  slot: string,
  kind: "sensor" | "accessory",
  itemId: string,
  quantity: number,
) {
  const isSensor = kind === "sensor";
  await executor
    .insert(sensorStock)
    .values({ zoneId, row, slot, sensorId: isSensor ? itemId : null, accessoryId: isSensor ? null : itemId, quantity })
    .onConflictDoUpdate({
      target: [
        sensorStock.zoneId,
        sensorStock.row,
        sensorStock.slot,
        isSensor ? sensorStock.sensorId : sensorStock.accessoryId,
      ],
      set: { quantity: sql`${sensorStock.quantity} + ${quantity}`, updatedAt: new Date() },
    });
}

// Edición en bloque desde el Resumen: cada entrada es una fila existente con su nueva
// cantidad absoluta, o null para quitarla. Va en una transacción para que "Guardar" sea
// todo o nada — no quedar con la mitad de las filas actualizadas si una falla.
const bulkStockSchema = z
  .array(
    z.object({
      id: z.string().uuid(),
      quantity: z.number().int().min(0, "La cantidad no puede ser negativa").nullable(),
    }),
  )
  .min(1);

export async function updateStockCellsAction(
  entries: { id: string; quantity: number | null }[],
): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = bulkStockSchema.safeParse(entries);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  await db.transaction(async (tx) => {
    for (const entry of parsed.data) {
      if (entry.quantity === null) {
        await tx.delete(sensorStock).where(eq(sensorStock.id, entry.id));
      } else {
        await tx
          .update(sensorStock)
          .set({ quantity: entry.quantity, updatedAt: new Date() })
          .where(eq(sensorStock.id, entry.id));
      }
    }
  });

  revalidatePath("/inventario/zonas");
  return { success: "Stock actualizado" };
}

const itemSchema = z.object({ kind: kindSchema, itemId: z.string().uuid() });

export async function removeItemStockAction(kind: "sensor" | "accessory", itemId: string): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = itemSchema.safeParse({ kind, itemId });
  if (!parsed.success) return { error: "Datos inválidos" };

  const column = parsed.data.kind === "sensor" ? sensorStock.sensorId : sensorStock.accessoryId;
  await db.delete(sensorStock).where(eq(column, parsed.data.itemId));

  revalidatePath("/inventario/zonas");
  return { success: "Stock eliminado" };
}

// Arrastrar un ítem a otra casilla (de la misma balda, de otra o de otra zona). Si la
// casilla destino ya tiene ese mismo ítem, se suman las unidades en su fila y la de
// origen desaparece.
const moveSchema = z.object({
  id: z.string().uuid(),
  zoneId: z.string().uuid(),
  row: z.number().int().min(TOP_ROW),
  slot: slotIdSchema.default(""),
});

export async function moveStockAction(input: {
  id: string;
  zoneId: string;
  row: number;
  slot?: string;
}): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { error: "Datos inválidos" };
  const { id, zoneId, row } = parsed.data;

  const zone = await loadZone(zoneId);
  if (!zone) return { error: "Zona inválida" };
  if (!isValidHueco(zone, row)) return { error: "Ese hueco ya no existe en esta zona" };
  const slot = resolveSlot(slotsFor(zone.shelfSlots, row), parsed.data.slot);

  const result = await db.transaction(async (tx): Promise<ActionState> => {
    const [source] = await tx.select().from(sensorStock).where(eq(sensorStock.id, id)).for("update");
    if (!source) return { error: "Ese stock ya no existe" };
    if (source.zoneId === zoneId && source.row === row && source.slot === slot) return {};

    const sameItem = source.sensorId
      ? eq(sensorStock.sensorId, source.sensorId)
      : eq(sensorStock.accessoryId, source.accessoryId!);
    const [target] = await tx
      .select()
      .from(sensorStock)
      .where(and(eq(sensorStock.zoneId, zoneId), eq(sensorStock.row, row), eq(sensorStock.slot, slot), sameItem))
      .for("update");

    const now = new Date();
    if (target) {
      await tx
        .update(sensorStock)
        .set({ quantity: target.quantity + source.quantity, updatedAt: now })
        .where(eq(sensorStock.id, target.id));
      await tx.delete(sensorStock).where(eq(sensorStock.id, source.id));
    } else {
      await tx.update(sensorStock).set({ zoneId, row, slot, updatedAt: now }).where(eq(sensorStock.id, source.id));
    }
    return { success: "Stock movido" };
  });

  revalidatePath("/inventario/zonas");
  return result;
}
