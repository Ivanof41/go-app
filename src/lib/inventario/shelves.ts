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
