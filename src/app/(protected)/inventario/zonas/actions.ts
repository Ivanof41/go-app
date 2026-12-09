"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/db";
import { zones, sensorStock } from "@/db/schema";
import { TOP_ROW, huecoLabel, isValidHueco } from "@/lib/inventario/shelves";

export type ActionState = { error?: string; success?: string } | undefined;

// --- Zonas ---

const zoneSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto").max(120),
  location: z.string().trim().max(255).optional().or(z.literal("")),
  furniture: z.string().trim().max(120).optional().or(z.literal("")),
  rows: z.coerce.number().int().min(1, "Mínimo 1 balda").max(12, "Máximo 12 baldas"),
  hasTop: z.boolean(),
});

function parseZoneForm(formData: FormData) {
  return {
    name: formData.get("name"),
    location: formData.get("location"),
    furniture: formData.get("furniture"),
    rows: formData.get("rows"),
    hasTop: formData.get("hasTop") === "true",
  };
}

export async function createZoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = zoneSchema.safeParse(parseZoneForm(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const [existing] = await db.select({ id: zones.id }).from(zones).where(eq(zones.name, parsed.data.name));
  if (existing) return { error: "Ya existe una zona con ese nombre" };

  const [{ total }] = await db.select({ total: count() }).from(zones);

  await db.insert(zones).values({
    name: parsed.data.name,
    location: parsed.data.location || null,
    furniture: parsed.data.furniture || null,
    rows: parsed.data.rows,
    hasTop: parsed.data.hasTop,
    position: total,
  });

  revalidatePath("/inventario/zonas");
  return { success: "Zona creada" };
}

const editZoneSchema = zoneSchema.extend({ id: z.string().uuid("Id inválido") });

export async function updateZoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = editZoneSchema.safeParse({ id: formData.get("id"), ...parseZoneForm(formData) });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const [existing] = await db.select({ id: zones.id }).from(zones).where(eq(zones.name, parsed.data.name));
  if (existing && existing.id !== parsed.data.id) return { error: "Ya existe una zona con ese nombre" };

  const [{ maxRow, hasTopStock }] = await db
    .select({
      maxRow: sql<number | null>`max(${sensorStock.row})`,
      hasTopStock: sql<boolean>`coalesce(bool_or(${sensorStock.row} = ${TOP_ROW}), false)`,
    })
    .from(sensorStock)
    .where(eq(sensorStock.zoneId, parsed.data.id));
  if (maxRow !== null && maxRow >= parsed.data.rows) {
    return {
      error: `No se puede reducir la estantería: hay stock en la balda ${maxRow + 1}. Muévelo o quítalo primero.`,
    };
  }
  if (hasTopStock && !parsed.data.hasTop) {
    return { error: "No se puede quitar la parte de arriba: tiene stock. Muévelo o quítalo primero." };
  }

  await db
    .update(zones)
    .set({
      name: parsed.data.name,
      location: parsed.data.location || null,
      furniture: parsed.data.furniture || null,
      rows: parsed.data.rows,
      hasTop: parsed.data.hasTop,
      updatedAt: new Date(),
    })
    .where(eq(zones.id, parsed.data.id));

  revalidatePath("/inventario/zonas");
  return { success: "Zona actualizada" };
}

const idSchema = z.object({ id: z.string().uuid("Id inválido") });

export async function deleteZoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = idSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) return { error: "Id inválido" };

  const [{ total }] = await db
    .select({ total: count() })
    .from(sensorStock)
    .where(eq(sensorStock.zoneId, parsed.data.id));
  if (total > 0) {
    return { error: `No puedes eliminar esta zona: tiene ${total} registro(s) de stock asociado(s)` };
  }

  await db.delete(zones).where(eq(zones.id, parsed.data.id));
  revalidatePath("/inventario/zonas");
  return { success: "Zona eliminada" };
}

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
// Cada fila de sensor_stock es "N unidades de un sensor/accesorio en un hueco" (zona +
// balda, o la parte de arriba). Se mantiene el nombre de tabla "sensor_stock" aunque
// también guarde accesorios — ver schema.ts.

async function loadZone(zoneId: string) {
  const [zone] = await db
    .select({ rows: zones.rows, hasTop: zones.hasTop, rowLabels: zones.rowLabels })
    .from(zones)
    .where(eq(zones.id, zoneId));
  return zone ?? null;
}

const kindSchema = z.enum(["sensor", "accessory"]);

const additionSchema = z.object({
  kind: kindSchema,
  itemId: z.string().uuid("Selecciona un sensor o accesorio"),
  quantity: z.number().int().min(1, "La cantidad tiene que ser al menos 1"),
});

const huecoSchema = z.object({
  zoneId: z.string().uuid("Selecciona una zona"),
  row: z.number().int().min(TOP_ROW),
  updates: z.array(
    z.object({
      id: z.string().uuid(),
      quantity: z.number().int().min(0, "La cantidad no puede ser negativa").nullable(),
    }),
  ),
  additions: z.array(additionSchema),
});

// Guarda de una vez lo editado en el modal de un hueco: cantidades nuevas (o null para
// quitar) de las filas que ya estaban, y altas nuevas. Un alta de un ítem que ya está en
// ese hueco suma sus unidades a la fila existente (un ítem aparece una vez por hueco).
export async function saveHuecoAction(input: {
  zoneId: string;
  row: number;
  updates: { id: string; quantity: number | null }[];
  additions: { kind: "sensor" | "accessory"; itemId: string; quantity: number }[];
}): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = huecoSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { zoneId, row, updates, additions } = parsed.data;

  const zone = await loadZone(zoneId);
  if (!zone) return { error: "Zona inválida" };
  if (!isValidHueco(zone, row)) return { error: "Ese hueco ya no existe en esta zona" };

  await db.transaction(async (tx) => {
    for (const update of updates) {
      const inHueco = and(eq(sensorStock.id, update.id), eq(sensorStock.zoneId, zoneId), eq(sensorStock.row, row));
      if (update.quantity === null) {
        await tx.delete(sensorStock).where(inHueco);
      } else {
        await tx.update(sensorStock).set({ quantity: update.quantity, updatedAt: new Date() }).where(inHueco);
      }
    }
    for (const addition of additions) {
      await insertOrAdd(tx, zoneId, row, addition.kind, addition.itemId, addition.quantity);
    }
  });

  revalidatePath("/inventario/zonas");
  return { success: "Hueco actualizado" };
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

  await insertOrAdd(db, zoneId, row, kind, itemId, quantity);

  revalidatePath("/inventario/zonas");
  return { success: `Stock agregado en ${huecoLabel(zone, row)}` };
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertOrAdd(
  executor: Executor,
  zoneId: string,
  row: number,
  kind: "sensor" | "accessory",
  itemId: string,
  quantity: number,
) {
  const isSensor = kind === "sensor";
  await executor
    .insert(sensorStock)
    .values({ zoneId, row, sensorId: isSensor ? itemId : null, accessoryId: isSensor ? null : itemId, quantity })
    .onConflictDoUpdate({
      target: [sensorStock.zoneId, sensorStock.row, isSensor ? sensorStock.sensorId : sensorStock.accessoryId],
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

// Arrastrar un ítem de un hueco a otro (misma zona u otra). Si el hueco destino ya tiene
// ese mismo ítem, se suman las unidades en su fila y la de origen desaparece.
const moveSchema = z.object({
  id: z.string().uuid(),
  zoneId: z.string().uuid(),
  row: z.number().int().min(TOP_ROW),
});

export async function moveStockAction(input: { id: string; zoneId: string; row: number }): Promise<ActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sesión expirada" };

  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { error: "Datos inválidos" };
  const { id, zoneId, row } = parsed.data;

  const zone = await loadZone(zoneId);
  if (!zone) return { error: "Zona inválida" };
  if (!isValidHueco(zone, row)) return { error: "Ese hueco ya no existe en esta zona" };

  const result = await db.transaction(async (tx): Promise<ActionState> => {
    const [source] = await tx.select().from(sensorStock).where(eq(sensorStock.id, id)).for("update");
    if (!source) return { error: "Ese stock ya no existe" };
    if (source.zoneId === zoneId && source.row === row) return {};

    const sameItem = source.sensorId
      ? eq(sensorStock.sensorId, source.sensorId)
      : eq(sensorStock.accessoryId, source.accessoryId!);
    const [target] = await tx
      .select()
      .from(sensorStock)
      .where(and(eq(sensorStock.zoneId, zoneId), eq(sensorStock.row, row), sameItem))
      .for("update");

    const now = new Date();
    if (target) {
      await tx
        .update(sensorStock)
        .set({ quantity: target.quantity + source.quantity, updatedAt: now })
        .where(eq(sensorStock.id, target.id));
      await tx.delete(sensorStock).where(eq(sensorStock.id, source.id));
    } else {
      await tx.update(sensorStock).set({ zoneId, row, updatedAt: now }).where(eq(sensorStock.id, source.id));
    }
    return { success: "Stock movido" };
  });

  revalidatePath("/inventario/zonas");
  return result;
}
