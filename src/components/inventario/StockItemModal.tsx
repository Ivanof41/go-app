"use client";

import { useState, useTransition } from "react";
import { Trash2, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { clsx } from "@/lib/clsx";
import { updateStockCellsAction } from "@/app/(protected)/inventario/zonas/actions";

export type StockLocation = {
  id: string;
  zoneName: string;
  huecoName: string;
  quantity: number;
};

// Edición desde el Resumen: una fila agregada (p. ej. "SDM630MCT — 12 uds en 1 zona")
// puede venir de varios huecos, así que el modal muestra cada ubicación con su cantidad
// editable y la opción de quitarla. Solo se envían al servidor las celdas que cambiaron.
export function StockItemModal({
  itemName,
  locations,
  onClose,
}: {
  itemName: string;
  locations: StockLocation[];
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => new Map(locations.map((l) => [l.id, String(l.quantity)])));
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startSave] = useTransition();

  function toggleRemoved(id: string) {
    setRemoved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const total = locations.reduce(
    (sum, l) => (removed.has(l.id) ? sum : sum + (Number.parseInt(values.get(l.id) ?? "", 10) || 0)),
    0,
  );

  function handleSave() {
    setError(null);
    const entries: { id: string; quantity: number | null }[] = [];
    for (const loc of locations) {
      if (removed.has(loc.id)) {
        entries.push({ id: loc.id, quantity: null });
        continue;
      }
      const raw = values.get(loc.id)?.trim() ?? "";
      const quantity = Number(raw);
      if (raw === "" || !Number.isInteger(quantity) || quantity < 0) {
        setError(`Cantidad inválida en ${loc.zoneName} — ${loc.huecoName}`);
        return;
      }
      if (quantity !== loc.quantity) entries.push({ id: loc.id, quantity });
    }
    if (entries.length === 0) {
      onClose();
      return;
    }
    startSave(async () => {
      const result = await updateStockCellsAction(entries);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal onClose={onClose} size="lg">
      <h3 className="text-base font-semibold text-c24-navy">{itemName}</h3>
      <p className="mt-1 text-sm text-c24-text-muted">Cantidad por ubicación</p>

      <ul className="mt-4 divide-y divide-c24-border rounded-md border border-c24-border">
        {locations.map((loc) => {
          const isRemoved = removed.has(loc.id);
          return (
            <li key={loc.id} className="flex items-center gap-3 px-3 py-2">
              <span className={clsx("flex-1 text-sm text-c24-navy", isRemoved && "text-c24-text-muted line-through")}>
                <span className="font-medium">{loc.zoneName}</span> — {loc.huecoName}
              </span>
              <Input
                type="number"
                min={0}
                step={1}
                aria-label="Cantidad"
                disabled={isRemoved}
                value={values.get(loc.id) ?? ""}
                onChange={(e) => setValues((prev) => new Map(prev).set(loc.id, e.target.value))}
                className="w-24! py-1.5!"
              />
              <button
                type="button"
                onClick={() => toggleRemoved(loc.id)}
                aria-label={isRemoved ? "Deshacer" : "Quitar de esta posición"}
                title={isRemoved ? "Deshacer" : "Quitar de esta posición"}
                className={clsx(
                  "inline-flex p-1.5 text-c24-text-muted",
                  isRemoved ? "hover:text-c24-navy" : "hover:text-c24-danger",
                )}
              >
                {isRemoved ? (
                  <Undo2 className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-right text-sm text-c24-navy">
        Total: <span className="font-semibold">{total}</span> uds
      </p>

      {error && <p className="mt-3 rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="ghost" fullWidth={false} onClick={onClose} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" fullWidth={false} onClick={handleSave} disabled={isPending}>
          {isPending ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </Modal>
  );
}
