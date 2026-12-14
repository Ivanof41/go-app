// La parte de arriba de un mueble se guarda como row = -1 (ver zones.hasTop en schema.ts).
export const TOP_ROW = -1;

type ZoneShape = { rows: number; hasTop: boolean; rowLabels?: string[] | null };

// Huecos de una zona en el orden en que se dibujan: la parte de arriba (si la tiene)
// y después las baldas de arriba abajo.
export function huecoRows(zone: ZoneShape): number[] {
  const baldas = Array.from({ length: zone.rows }, (_, i) => i);
  return zone.hasTop ? [TOP_ROW, ...baldas] : baldas;
}

export function huecoLabel(zone: Pick<ZoneShape, "rowLabels">, row: number): string {
  if (row === TOP_ROW) return "Arriba";
  const custom = zone.rowLabels?.[row];
  return custom && custom.trim() ? custom : `Balda ${row + 1}`;
}

export function isValidHueco(zone: ZoneShape, row: number): boolean {
  return row === TOP_ROW ? zone.hasTop : Number.isInteger(row) && row >= 0 && row < zone.rows;
}

// --- Casillas ---

export type ShelfSlot = { id: string; label: string; size: number };
export type ShelfSlots = Record<string, ShelfSlot[]> | null | undefined;

// La primera casilla de un hueco siempre tiene id "": así el stock que ya existía antes
// de las casillas (slot = "") cae en ella sin migrar nada, y un hueco sin dividir es
// simplemente una única casilla "".
export const DEFAULT_SLOT: ShelfSlot = { id: "", label: "", size: 1 };

export const MAX_SLOTS = 12;

export function slotsFor(shelfSlots: ShelfSlots, row: number): ShelfSlot[] {
  const slots = shelfSlots?.[String(row)];
  return slots && slots.length > 0 ? slots : [DEFAULT_SLOT];
}

// Casilla en la que se muestra un ítem: la suya si existe, si no (casilla borrada o
// stock anterior a la división) la primera.
export function resolveSlot(slots: ShelfSlot[], slot: string): string {
  return slots.some((s) => s.id === slot) ? slot : slots[0].id;
}

export function slotLabel(slots: ShelfSlot[], id: string): string {
  const index = Math.max(0, slots.findIndex((s) => s.id === id));
  return slots[index].label.trim() || `Casilla ${index + 1}`;
}

// "Balda 4" o, si el hueco está dividido, "Balda 4 · Casilla 2".
export function locationLabel(
  zone: { rowLabels?: string[] | null; shelfSlots?: ShelfSlots },
  row: number,
  slot: string,
): string {
  const slots = slotsFor(zone.shelfSlots, row);
  const base = huecoLabel(zone, row);
  return slots.length > 1 ? `${base} · ${slotLabel(slots, resolveSlot(slots, slot))}` : base;
}

export function newSlotId(): string {
  return Math.random().toString(36).slice(2, 10);
}
