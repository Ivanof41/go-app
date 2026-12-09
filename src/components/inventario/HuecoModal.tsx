"use client";

import { useState, useTransition } from "react";
import { Trash2, Undo2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { IconSelect } from "@/components/ui/IconSelect";
import { getSensorTypeIcon } from "@/lib/inventario/sensor-types";
import { huecoLabel } from "@/lib/inventario/shelves";
import { saveHuecoAction } from "@/app/(protected)/inventario/zonas/actions";
import { clsx } from "@/lib/clsx";
import type { ShelfItem, ShelfZone } from "@/components/inventario/Shelving";

type ItemOption = { id: string; name: string; type: string };
type Kind = "sensor" | "accessory";
type Addition = { key: number; kind: Kind; itemId: string; name: string; type: string; quantity: string };

// Todo lo que hay en un hueco (una balda o la parte de arriba) en un solo modal: cambiar
// cantidades, quitar ítems y añadir nuevos. Nada se guarda hasta pulsar "Guardar", y
// entonces va todo junto en una transacción (saveHuecoAction).
export function HuecoModal({
  zone,
  row,
  items,
  sensorOptions,
  accessoryOptions,
  onClose,
}: {
  zone: ShelfZone;
  row: number;
  items: ShelfItem[];
  sensorOptions: ItemOption[];
  accessoryOptions: ItemOption[];
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => new Map(items.map((i) => [i.id, String(i.quantity)])));
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [additions, setAdditions] = useState<Addition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startSave] = useTransition();

  const canSensor = sensorOptions.length > 0;
  const canAccessory = accessoryOptions.length > 0;
  const [kind, setKind] = useState<Kind>(canSensor ? "sensor" : "accessory");
  const optionsForKind = kind === "sensor" ? sensorOptions : accessoryOptions;
  const [newItemId, setNewItemId] = useState(optionsForKind[0]?.id ?? "");
  const [newQuantity, setNewQuantity] = useState("1");

  function handleKindChange(next: Kind) {
    setKind(next);
    setNewItemId((next === "sensor" ? sensorOptions : accessoryOptions)[0]?.id ?? "");
  }

  function toggleRemoved(id: string) {
    setRemoved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleAdd() {
    setError(null);
    const quantity = Number(newQuantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError("La cantidad a añadir tiene que ser un número entero mayor que 0");
      return;
    }
    const option = optionsForKind.find((o) => o.id === newItemId);
    if (!option) return;

    // Si ya está en el hueco, se suma a su fila en vez de crear una línea nueva.
    const existing = items.find((i) => i.kind === kind && i.itemId === option.id);
    if (existing) {
      const current = Number.parseInt(values.get(existing.id) ?? "0", 10) || 0;
      setValues((prev) => new Map(prev).set(existing.id, String(current + quantity)));
      setRemoved((prev) => {
        const next = new Set(prev);
        next.delete(existing.id);
        return next;
      });
    } else {
      setAdditions((prev) => {
        const pending = prev.find((a) => a.kind === kind && a.itemId === option.id);
        if (pending) {
          return prev.map((a) =>
            a === pending ? { ...a, quantity: String((Number.parseInt(a.quantity, 10) || 0) + quantity) } : a,
          );
        }
        return [...prev, { key: Date.now(), kind, itemId: option.id, name: option.name, type: option.type, quantity: String(quantity) }];
      });
    }
    setNewQuantity("1");
  }

  function handleSave() {
    setError(null);
    const updates: { id: string; quantity: number | null }[] = [];
    for (const item of items) {
      if (removed.has(item.id)) {
        updates.push({ id: item.id, quantity: null });
        continue;
      }
      const raw = values.get(item.id)?.trim() ?? "";
      const quantity = Number(raw);
      if (raw === "" || !Number.isInteger(quantity) || quantity < 0) {
        setError(`Cantidad inválida para "${item.itemName}"`);
        return;
      }
      if (quantity !== item.quantity) updates.push({ id: item.id, quantity });
    }
    const parsedAdditions: { kind: Kind; itemId: string; quantity: number }[] = [];
    for (const a of additions) {
      const quantity = Number(a.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        setError(`Cantidad inválida para "${a.name}"`);
        return;
      }
      parsedAdditions.push({ kind: a.kind, itemId: a.itemId, quantity });
    }
    if (updates.length === 0 && parsedAdditions.length === 0) {
      onClose();
      return;
    }
    startSave(async () => {
      const result = await saveHuecoAction({ zoneId: zone.id, row, updates, additions: parsedAdditions });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  const total =
    items.reduce(
      (sum, i) => (removed.has(i.id) ? sum : sum + (Number.parseInt(values.get(i.id) ?? "", 10) || 0)),
      0,
    ) + additions.reduce((sum, a) => sum + (Number.parseInt(a.quantity, 10) || 0), 0);

  return (
    <Modal onClose={onClose} size="xl">
      <div className="flex items-end justify-between gap-4 border-b border-c24-border pb-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-c24-text-muted uppercase">{zone.name}</p>
          <h3 className="text-lg font-semibold text-c24-navy">{huecoLabel(zone, row)}</h3>
        </div>
        <p className="text-sm text-c24-text-muted">
          Total: <span className="font-semibold text-c24-navy">{total}</span> uds
        </p>
      </div>

      <h4 className="mt-4 text-sm font-semibold text-c24-navy">En este hueco</h4>
      {items.length + additions.length === 0 ? (
        <p className="mt-2 rounded-md border border-dashed border-c24-border px-3 py-6 text-center text-sm text-c24-text-muted">
          Este hueco está vacío. Añade algo abajo.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-c24-border rounded-md border border-c24-border">
          {items.map((item) => {
            const isRemoved = removed.has(item.id);
            const Icon = getSensorTypeIcon(item.itemType);
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                <Icon className="h-4 w-4 shrink-0 text-c24-navy" strokeWidth={1.75} />
                <span
                  className={clsx("flex-1 text-sm text-c24-navy", isRemoved && "text-c24-text-muted line-through")}
                >
                  {item.itemName}
                  {item.kind === "accessory" && (
                    <span className="ml-1.5 text-xs text-c24-text-muted">(accesorio)</span>
                  )}
                </span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  aria-label="Cantidad"
                  disabled={isRemoved}
                  value={values.get(item.id) ?? ""}
                  onChange={(e) => setValues((prev) => new Map(prev).set(item.id, e.target.value))}
                  className="w-20! py-1.5!"
                />
                <button
                  type="button"
                  onClick={() => toggleRemoved(item.id)}
                  aria-label={isRemoved ? "Deshacer" : "Quitar del hueco"}
                  title={isRemoved ? "Deshacer" : "Quitar del hueco"}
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
          {additions.map((a) => {
            const Icon = getSensorTypeIcon(a.type);
            return (
              <li key={a.key} className="flex items-center gap-3 bg-c24-teal-light/50 px-3 py-2">
                <Icon className="h-4 w-4 shrink-0 text-c24-navy" strokeWidth={1.75} />
                <span className="flex-1 text-sm text-c24-navy">
                  {a.name}
                  <span className="ml-1.5 text-xs font-medium text-c24-teal-dark">nuevo</span>
                </span>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  aria-label="Cantidad"
                  value={a.quantity}
                  onChange={(e) =>
                    setAdditions((prev) => prev.map((x) => (x.key === a.key ? { ...x, quantity: e.target.value } : x)))
                  }
                  className="w-20! py-1.5!"
                />
                <button
                  type="button"
                  onClick={() => setAdditions((prev) => prev.filter((x) => x.key !== a.key))}
                  aria-label="Descartar"
                  title="Descartar"
                  className="inline-flex p-1.5 text-c24-text-muted hover:text-c24-danger"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {canSensor || canAccessory ? (
        <div className="mt-5 flex flex-col gap-3 rounded-lg bg-c24-teal-light/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-c24-navy">Añadir al hueco</h4>
            {canSensor && canAccessory && (
            <div className="flex rounded-md border border-c24-border bg-white p-1">
              {(["sensor", "accessory"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKindChange(k)}
                  className={clsx(
                    "rounded-md px-3 py-1 text-sm font-medium transition",
                    kind === k ? "bg-c24-navy text-white" : "text-c24-text-muted hover:text-c24-navy",
                  )}
                >
                  {k === "sensor" ? "Sensor" : "Accesorio"}
                </button>
              ))}
            </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-64 flex-1">
              <IconSelect
                id="hueco-item"
                options={optionsForKind.map((o) => ({ value: o.id, label: o.name, icon: getSensorTypeIcon(o.type) }))}
                value={newItemId}
                onChange={setNewItemId}
              />
            </div>
            <Input
              type="number"
              min={1}
              step={1}
              aria-label="Cantidad a añadir"
              value={newQuantity}
              onChange={(e) => setNewQuantity(e.target.value)}
              className="w-20!"
            />
            <Button type="button" variant="ghost" fullWidth={false} onClick={handleAdd} disabled={!newItemId} className="bg-white">
              + Añadir
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-c24-text-muted">
          Todavía no hay sensores ni accesorios registrados. Crea uno primero en Inventario → Sensores.
        </p>
      )}

      {error && <p className="mt-3 rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-c24-border pt-4">
        {(removed.size > 0 || additions.length > 0) && (
          <span className="mr-auto text-xs text-c24-text-muted">Los cambios se aplican al pulsar Guardar.</span>
        )}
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
