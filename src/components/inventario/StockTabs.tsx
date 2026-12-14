"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Card } from "@/components/ui/Card";
import { ShelfLegend, Shelving, groupByFurniture, type ShelfZone } from "@/components/inventario/Shelving";
import { BaldaModal } from "@/components/inventario/BaldaModal";
import { StockTotalsTable } from "@/components/inventario/StockTotalsTable";
import { formatEuro } from "@/lib/inventario/format";
import { resolveSlot, slotsFor } from "@/lib/inventario/shelves";
import { clsx } from "@/lib/clsx";
import { moveStockAction } from "@/app/(protected)/inventario/zonas/actions";
import type { StockTotalRow } from "@/lib/inventario/stock-totals";

type ItemOption = { id: string; name: string; type: string };
type Move = { stockId: string; zoneId: string; row: number; slot: string };

// Misma lógica que moveStockAction (mover, o sumar si la casilla destino ya tiene ese
// ítem), aplicada en el cliente para que la caja cambie de sitio apenas se suelta en vez
// de esperar el ida y vuelta al servidor.
function applyMove(zones: ShelfZone[], move: Move): ShelfZone[] {
  const source = zones.flatMap((z) => z.stock).find((s) => s.id === move.stockId);
  const targetZone = zones.find((z) => z.id === move.zoneId);
  if (!source || !targetZone) return zones;
  const slots = slotsFor(targetZone.shelfSlots, move.row);
  const slot = resolveSlot(slots, move.slot);
  const sourceSlot = resolveSlot(slotsFor(zones.find((z) => z.id === source.zoneId)?.shelfSlots, source.row), source.slot);
  if (source.zoneId === move.zoneId && source.row === move.row && sourceSlot === slot) return zones;
  const target = targetZone.stock.find(
    (s) =>
      s !== source &&
      s.row === move.row &&
      resolveSlot(slots, s.slot) === slot &&
      s.kind === source.kind &&
      s.itemId === source.itemId,
  );

  return zones.map((zone) => {
    let stock = zone.stock.filter((s) => s !== source);
    if (zone.id === move.zoneId) {
      stock = target
        ? stock.map((s) => (s === target ? { ...s, quantity: s.quantity + source.quantity } : s))
        : [...stock, { ...source, zoneId: move.zoneId, row: move.row, slot }];
    }
    return { ...zone, stock };
  });
}

export function StockTabs({
  zones,
  sensorOptions,
  accessoryOptions,
  stockTotals,
  totalCost,
  totalSale,
  missingPriceCount,
  initialTab,
  canEdit,
}: {
  zones: ShelfZone[];
  sensorOptions: ItemOption[];
  accessoryOptions: ItemOption[];
  stockTotals: StockTotalRow[];
  totalCost: number;
  totalSale: number;
  missingPriceCount: number;
  initialTab: "resumen" | "zonas";
  canEdit: boolean;
}) {
  const [tab, setTab] = useState<"resumen" | "zonas">(initialTab);
  const [optimisticZones, addOptimisticMove] = useOptimistic(zones, applyMove);
  const [, startMove] = useTransition();
  const [moveError, setMoveError] = useState<string | null>(null);
  const [openHueco, setOpenHueco] = useState<{ zoneId: string; row: number } | null>(null);
  const totalProfit = totalSale - totalCost;
  const hasStock = stockTotals.length > 0;

  function handleMoveItem(stockId: string, zoneId: string, row: number, slot: string) {
    setMoveError(null);
    startMove(async () => {
      addOptimisticMove({ stockId, zoneId, row, slot });
      const result = await moveStockAction({ id: stockId, zoneId, row, slot });
      if (result?.error) setMoveError(result.error);
    });
  }

  // Se busca la zona en cada render (y no se guarda el objeto al abrir) para que el modal
  // vea el stock actualizado si algo cambia mientras está abierto.
  const huecoZone = openHueco ? zones.find((z) => z.id === openHueco.zoneId) : undefined;

  return (
    <div>
      <div className="flex w-fit rounded-md border border-c24-border p-1">
        <button
          type="button"
          onClick={() => setTab("zonas")}
          className={clsx(
            "rounded-md px-4 py-1.5 text-sm font-medium transition",
            tab === "zonas" ? "bg-c24-navy text-white" : "text-c24-text-muted hover:text-c24-navy",
          )}
        >
          Zonas ({zones.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("resumen")}
          className={clsx(
            "rounded-md px-4 py-1.5 text-sm font-medium transition",
            tab === "resumen" ? "bg-c24-navy text-white" : "text-c24-text-muted hover:text-c24-navy",
          )}
        >
          Resumen
        </button>
      </div>

      <div className="mt-6">
        {tab === "resumen" ? (
          <>
            {hasStock && (
              <>
                <Card className="flex w-fit flex-wrap gap-8">
                  <div>
                    <p className="text-xs text-white/60">Costo total</p>
                    <p className="text-xl font-semibold text-white">{formatEuro(totalCost)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-white/60">Venta total</p>
                    <p className="text-xl font-semibold text-white">{formatEuro(totalSale)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-white/60">Beneficio estimado</p>
                    <p className={clsx("text-xl font-semibold", totalProfit >= 0 ? "text-c24-teal" : "text-red-400")}>
                      {formatEuro(totalProfit)}
                    </p>
                  </div>
                </Card>
                {missingPriceCount > 0 && (
                  <p className="mt-2 text-xs text-c24-text-muted">
                    {missingPriceCount} registro(s) de stock no tienen precio de compra/venta definido y no están
                    incluidos en estos totales.
                  </p>
                )}
              </>
            )}
            <StockTotalsTable rows={stockTotals} zones={zones} canEdit={canEdit} />
          </>
        ) : zones.length === 0 ? (
          <Card dashed className="flex flex-col items-center gap-1 py-12 text-center">
            <p className="text-sm text-white/60">Aún no hay zonas creadas</p>
          </Card>
        ) : (
          <>
            {moveError && (
              <p className="mb-3 w-fit rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{moveError}</p>
            )}
            <div className="mb-4">
              <ShelfLegend zones={optimisticZones} />
            </div>
            <div className="flex flex-wrap items-start gap-6">
              {groupByFurniture(optimisticZones).map((group) => (
                <Shelving
                  key={group.key}
                  title={group.title}
                  modules={group.modules}
                  onOpenHueco={(zone, row) => setOpenHueco({ zoneId: zone.id, row })}
                  onMoveItem={handleMoveItem}
                  readOnly={!canEdit}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {canEdit && openHueco && huecoZone && (
        <BaldaModal
          key={`${openHueco.zoneId}-${openHueco.row}`}
          zone={huecoZone}
          row={openHueco.row}
          items={huecoZone.stock.filter((s) => s.row === openHueco.row)}
          sensorOptions={sensorOptions}
          accessoryOptions={accessoryOptions}
          onClose={() => setOpenHueco(null)}
        />
      )}
    </div>
  );
}
