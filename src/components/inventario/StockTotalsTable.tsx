"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown, Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Tooltip } from "@/components/ui/Tooltip";
import { StockItemModal, type StockLocation } from "@/components/inventario/StockItemModal";
import { removeItemStockAction } from "@/app/(protected)/inventario/zonas/actions";
import { locationLabel, type ShelfSlots } from "@/lib/inventario/shelves";
import { getSensorTypeIcon, getSensorTypeLabel } from "@/lib/inventario/sensor-types";
import { formatEuro } from "@/lib/inventario/format";
import { clsx } from "@/lib/clsx";
import type { StockTotalRow } from "@/lib/inventario/stock-totals";

type SortKey = "type" | "itemName" | "kind" | "quantity" | "zoneCount" | "purchasePrice" | "salePrice";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "type", label: "Tipo" },
  { key: "itemName", label: "Nombre" },
  { key: "kind", label: "Clase" },
  { key: "quantity", label: "Cantidad total" },
  { key: "zoneCount", label: "Zonas" },
  { key: "purchasePrice", label: "P. compra" },
  { key: "salePrice", label: "P. venta" },
];

type ZoneForLocations = {
  name: string;
  rowLabels: string[] | null;
  shelfSlots: ShelfSlots;
  stock: { id: string; row: number; slot: string; kind: "sensor" | "accessory"; itemId: string; quantity: number }[];
};

export function StockTotalsTable({
  rows,
  zones,
  canEdit = true,
}: {
  rows: StockTotalRow[];
  zones: ZoneForLocations[];
  canEdit?: boolean;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("itemName");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [editTarget, setEditTarget] = useState<StockTotalRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockTotalRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();

  function locationsFor(row: StockTotalRow): StockLocation[] {
    return zones.flatMap((zone) =>
      zone.stock
        .filter((s) => s.kind === row.kind && s.itemId === row.itemId)
        .sort((a, b) => a.row - b.row)
        .map((s) => ({
          id: s.id,
          zoneName: zone.name,
          huecoName: locationLabel(zone, s.row, s.slot),
          quantity: s.quantity,
        })),
    );
  }

  function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    startDelete(async () => {
      const result = await removeItemStockAction(deleteTarget.kind, deleteTarget.itemId);
      if (result?.error) {
        setDeleteError(result.error);
        return;
      }
      setDeleteTarget(null);
    });
  }

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const sortedRows = useMemo(() => {
    const sorted = [...rows].sort((a, b) => {
      let cmp: number;
      if (sortKey === "type") {
        cmp = getSensorTypeLabel(a.itemType).localeCompare(getSensorTypeLabel(b.itemType));
      } else if (sortKey === "kind") {
        cmp = a.kind.localeCompare(b.kind);
      } else if (sortKey === "quantity" || sortKey === "zoneCount") {
        cmp = a[sortKey] - b[sortKey];
      } else if (sortKey === "purchasePrice" || sortKey === "salePrice") {
        cmp = (a[sortKey] ?? -Infinity) - (b[sortKey] ?? -Infinity);
      } else {
        cmp = a.itemName.localeCompare(b.itemName);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [rows, sortKey, sortDir]);

  if (rows.length === 0) return null;

  return (
    <div className="mt-8">
      <h2 className="text-xs font-semibold tracking-wide text-c24-text-muted uppercase">
        Total por dispositivo/accesorio (todas las zonas)
      </h2>
      <div className="-mx-3 mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-c24-border text-left text-c24-text-muted">
              {COLUMNS.map((col) => {
                const active = sortKey === col.key;
                const SortIcon = active ? (sortDir === "asc" ? ChevronUp : ChevronDown) : ChevronsUpDown;
                return (
                  <th key={col.key} className="px-3 py-2 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={clsx(
                        "group flex items-center gap-1 transition hover:text-c24-navy",
                        active && "text-c24-navy",
                      )}
                    >
                      {col.label}
                      <SortIcon
                        className={clsx(
                          "h-3.5 w-3.5 transition-opacity",
                          active ? "opacity-100" : "opacity-40 group-hover:opacity-100",
                        )}
                        strokeWidth={1.75}
                      />
                    </button>
                  </th>
                );
              })}
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-c24-border">
            {sortedRows.map((row) => {
              const Icon = getSensorTypeIcon(row.itemType);
              return (
                <tr
                  key={`${row.kind}-${row.itemId}`}
                  onClick={canEdit ? () => setEditTarget(row) : undefined}
                  className={clsx("transition hover:bg-c24-teal-light/50", canEdit && "cursor-pointer")}
                >
                  <td className="px-3 py-2.5">
                    <span
                      title={getSensorTypeLabel(row.itemType)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-c24-navy"
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-c24-navy">{row.itemName}</td>
                  <td className="px-3 py-2.5 text-c24-navy">{row.kind === "sensor" ? "Dispositivo" : "Accesorio"}</td>
                  <td className="px-3 py-2.5 text-c24-navy">{row.quantity}</td>
                  <td className="px-3 py-2.5 text-c24-navy">{row.zoneCount}</td>
                  <td className="px-3 py-2.5 text-c24-navy">{formatEuro(row.purchasePrice)}</td>
                  <td className="px-3 py-2.5 text-c24-navy">{formatEuro(row.salePrice)}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                    <>
                    <Tooltip label="Modificar cantidades">
                      <button
                        type="button"
                        aria-label="Modificar"
                        onClick={() => setEditTarget(row)}
                        className="inline-flex p-1.5 text-c24-text-muted hover:text-c24-navy"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </Tooltip>
                    <Tooltip label="Eliminar todo el stock">
                      <button
                        type="button"
                        aria-label="Eliminar"
                        onClick={() => {
                          setDeleteTarget(row);
                          setDeleteError(null);
                        }}
                        className="inline-flex p-1.5 text-c24-text-muted hover:text-c24-danger"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </Tooltip>
                    </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editTarget && (
        <StockItemModal
          key={`${editTarget.kind}-${editTarget.itemId}`}
          itemName={editTarget.itemName}
          locations={locationsFor(editTarget)}
          onClose={() => setEditTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Eliminar stock"
          description={`¿Quitar las ${deleteTarget.quantity} uds de "${deleteTarget.itemName}" de todas las zonas? El dispositivo/accesorio sigue existiendo en el catálogo.`}
          isPending={isDeleting}
          error={deleteError}
          onConfirm={handleConfirmDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
