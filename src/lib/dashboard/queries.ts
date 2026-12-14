import { getZonesWithStock } from "@/lib/inventario/zones-queries";
import { listSensors, listAccessories } from "@/lib/inventario/queries";
import { getMontajeStatusCounts, listMontajesForMap } from "@/lib/montajes/queries";
import type { CurrentUser } from "@/lib/current-user";
import { can, isAdmin } from "@/lib/permissions";

// Cada bloque solo se calcula (y se muestra) si el usuario tiene acceso a esa sección.
// Los montajes de un instalador se limitan a los suyos.
export async function getDashboardStats(user: CurrentUser) {
  const showMontajes = can(user, "montajes");
  const showStock = can(user, "stock");
  const showCatalog = can(user, "dispositivos");
  const scope = isAdmin(user) ? undefined : { userId: user.id };

  const [montajeCounts, zones, sensors, accessories, mapMontajes] = await Promise.all([
    showMontajes ? getMontajeStatusCounts(scope) : null,
    showStock ? getZonesWithStock() : null,
    showCatalog ? listSensors() : null,
    showCatalog ? listAccessories() : null,
    showMontajes ? listMontajesForMap(scope) : null,
  ]);

  // Mismo cálculo que la pestaña Resumen de /inventario/zonas (incluye el costo de los
  // accesorios en pack de cada sensor) — así el número de esta tarjeta coincide exacto
  // con el de esa página en vez de ser "parecido".
  const allStock = zones?.flatMap((z) => z.stock) ?? [];
  const stockValue = allStock.reduce((sum, s) => sum + ((s.purchasePrice ?? 0) + s.accessoriesCost) * s.quantity, 0);
  const stockUnits = allStock.reduce((sum, s) => sum + s.quantity, 0);

  // A nivel de catálogo (no de celda de stock): cuántos sensores/accesorios dados de
  // alta todavía no tienen cargado un precio, sin importar si están o no en alguna zona.
  const missingPriceCount =
    sensors && accessories
      ? sensors.filter((s) => s.purchasePrice === null || s.salePrice === null).length +
        accessories.filter((a) => a.purchasePrice === null || a.salePrice === null).length
      : null;

  return {
    montajesEnCurso: montajeCounts?.enCurso ?? null,
    montajesPreparados: montajeCounts?.preparados ?? null,
    stockValue: zones ? stockValue : null,
    stockUnits: zones ? stockUnits : null,
    missingPriceCount,
    mapMontajes,
  };
}
