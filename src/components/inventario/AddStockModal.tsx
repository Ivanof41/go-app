"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { IconSelect } from "@/components/ui/IconSelect";
import { getSensorTypeIcon } from "@/lib/inventario/sensor-types";
import { huecoLabel, huecoRows, locationLabel, resolveSlot, slotsFor } from "@/lib/inventario/shelves";
import { addStockAction } from "@/app/(protected)/inventario/zonas/actions";
import { clsx } from "@/lib/clsx";
import type { ShelfZone } from "@/components/inventario/Shelving";

type ItemOption = { id: string; name: string; type: string };
type Kind = "sensor" | "accessory";

export function AddStockModal({
  sensorOptions,
  accessoryOptions,
  zones,
  onSaved,
  onClose,
}: {
  sensorOptions: ItemOption[];
  accessoryOptions: ItemOption[];
  zones: ShelfZone[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const canSensor = sensorOptions.length > 0;
  const canAccessory = accessoryOptions.length > 0;
  const [kind, setKind] = useState<Kind>(canSensor ? "sensor" : "accessory");
  const optionsForKind = kind === "sensor" ? sensorOptions : accessoryOptions;
  const [itemId, setItemId] = useState(optionsForKind[0]?.id ?? "");
  const [zoneId, setZoneId] = useState("");
  const [row, setRow] = useState<string>("");
  const [slot, setSlot] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startSave] = useTransition();

  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const rowSlots = zone && row !== "" ? slotsFor(zone.shelfSlots, Number(row)) : [];
  const chosenSlot = rowSlots.length > 0 ? resolveSlot(rowSlots, slot) : "";

  function handleKindChange(next: Kind) {
    setKind(next);
    setItemId((next === "sensor" ? sensorOptions : accessoryOptions)[0]?.id ?? "");
  }

  function handleSave() {
    setError(null);
    const amount = Number(quantity);
    if (!itemId || !zone || row === "") {
      setError("Elige qué, en qué zona y en qué hueco");
      return;
    }
    if (!Number.isInteger(amount) || amount < 1) {
      setError("La cantidad tiene que ser un número entero mayor que 0");
      return;
    }
    startSave(async () => {
      const result = await addStockAction({
        kind,
        itemId,
        zoneId: zone.id,
        row: Number(row),
        slot: chosenSlot,
        quantity: amount,
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onSaved();
    });
  }

  if (!canSensor && !canAccessory) {
    return (
      <Modal onClose={onClose}>
        <h3 className="text-base font-semibold text-c24-navy">Agregar stock</h3>
        <p className="mt-3 text-sm text-c24-text-muted">
          Todavía no hay dispositivos ni accesorios registrados. Crea uno primero en Inventario → Dispositivos.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" fullWidth={false} onClick={onClose}>
            Cerrar
          </Button>
          <Link
            href="/inventario/sensores"
            className="rounded-md bg-c24-navy px-4 py-2.5 text-sm font-medium text-white transition hover:bg-c24-teal-dark"
          >
            Ir a Dispositivos
          </Link>
        </div>
      </Modal>
    );
  }

  const selectedItem = optionsForKind.find((o) => o.id === itemId);
  const already =
    zone && row !== ""
      ? zone.stock.find(
          (st) =>
            st.row === Number(row) &&
            resolveSlot(rowSlots, st.slot) === chosenSlot &&
            st.kind === kind &&
            st.itemId === itemId,
        )?.quantity ?? 0
      : 0;
  const amount = Number(quantity);

  return (
    <Modal onClose={onClose} size="xl">
      <div className="flex flex-col gap-1 border-b border-c24-border pb-3">
        <h3 className="text-lg font-semibold text-c24-navy">Agregar stock</h3>
        <p className="text-sm text-c24-text-muted">Elige qué vas a guardar, en qué hueco y cuántas unidades.</p>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        <Step number={1} title="¿Qué?">
          {canSensor && canAccessory && (
            <div className="flex w-fit rounded-md border border-c24-border p-1">
              {(["sensor", "accessory"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKindChange(k)}
                  className={clsx(
                    "rounded-md px-4 py-1.5 text-sm font-medium transition",
                    kind === k ? "bg-c24-navy text-white" : "text-c24-text-muted hover:text-c24-navy",
                  )}
                >
                  {k === "sensor" ? "Dispositivo" : "Accesorio"}
                </button>
              ))}
            </div>
          )}
          <IconSelect
            id="add-item"
            searchable
            options={optionsForKind.map((o) => ({ value: o.id, label: o.name, icon: getSensorTypeIcon(o.type) }))}
            value={itemId}
            onChange={setItemId}
          />
        </Step>

        <Step number={2} title="¿Dónde?">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-c24-text-muted">Zona</span>
            <div className="flex flex-wrap gap-2">
              {zones.map((z) => (
                <ChipButton
                  key={z.id}
                  active={z.id === zoneId}
                  onClick={() => {
                    setZoneId(z.id);
                    setRow("0"); // Balda 1 por defecto: toda zona tiene al menos una balda.
                    setSlot("");
                  }}
                >
                  {z.name}
                </ChipButton>
              ))}
            </div>
          </div>
          {zone && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-c24-text-muted">Hueco</span>
              <div className="flex flex-wrap gap-2">
                {huecoRows(zone).map((r) => {
                  const count = zone.stock.filter((st) => st.row === r).reduce((sum, st) => sum + st.quantity, 0);
                  return (
                    <ChipButton
                      key={r}
                      active={String(r) === row}
                      onClick={() => {
                        setRow(String(r));
                        setSlot("");
                      }}
                    >
                      {huecoLabel(zone, r)}
                      <span className="ml-1.5 text-xs opacity-60">{count} uds</span>
                    </ChipButton>
                  );
                })}
              </div>
            </div>
          )}
          {zone && rowSlots.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-c24-text-muted">Casilla</span>
              <div className="flex flex-wrap gap-2">
                {rowSlots.map((s, i) => {
                  const count = zone.stock
                    .filter((st) => st.row === Number(row) && resolveSlot(rowSlots, st.slot) === s.id)
                    .reduce((sum, st) => sum + st.quantity, 0);
                  return (
                    <ChipButton key={s.id || "default"} active={s.id === chosenSlot} onClick={() => setSlot(s.id)}>
                      {s.label.trim() || `Casilla ${i + 1}`}
                      <span className="ml-1.5 text-xs opacity-60">{count} uds</span>
                    </ChipButton>
                  );
                })}
              </div>
            </div>
          )}
        </Step>

        <Step number={3} title="¿Cuántas?">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center">
              <button
                type="button"
                aria-label="Restar una"
                onClick={() => setQuantity(String(Math.max(1, (Number.parseInt(quantity, 10) || 1) - 1)))}
                className="h-[42px] w-10 rounded-l-md border border-c24-border text-lg text-c24-navy transition hover:bg-c24-teal-light"
              >
                −
              </button>
              <Input
                id="add-quantity"
                type="number"
                min={1}
                step={1}
                aria-label="Cantidad"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-24! rounded-none! border-x-0! text-center"
              />
              <button
                type="button"
                aria-label="Sumar una"
                onClick={() => setQuantity(String((Number.parseInt(quantity, 10) || 0) + 1))}
                className="h-[42px] w-10 rounded-r-md border border-c24-border text-lg text-c24-navy transition hover:bg-c24-teal-light"
              >
                +
              </button>
            </div>
            {already > 0 && (
              <p className="text-sm text-c24-text-muted">
                Ya hay <span className="font-medium text-c24-navy">{already}</span> en ese hueco; se sumarán.
              </p>
            )}
          </div>
        </Step>

        {selectedItem && zone && row !== "" && Number.isInteger(amount) && amount > 0 && (
          <p className="rounded-md bg-c24-teal-light px-3 py-2.5 text-sm text-c24-navy">
            Se añadirán <span className="font-semibold">{amount} uds</span> de{" "}
            <span className="font-semibold">{selectedItem.name}</span> en{" "}
            <span className="font-semibold">
              {zone.name} — {locationLabel(zone, Number(row), chosenSlot)}
            </span>
            {already > 0 && <> (quedarán {already + amount})</>}.
          </p>
        )}

        {error && <p className="rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-c24-border pt-4">
          <Button type="button" variant="ghost" fullWidth={false} onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" fullWidth={false} onClick={handleSave} disabled={isPending || !zone || !itemId}>
            {isPending ? "Guardando…" : "Agregar stock"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-c24-navy text-xs font-semibold text-white">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <h4 className="text-sm font-semibold text-c24-navy">{title}</h4>
        {children}
      </div>
    </section>
  );
}

function ChipButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "rounded-md border px-3 py-1.5 text-sm font-medium transition",
        active
          ? "border-c24-navy bg-c24-navy text-white"
          : "border-c24-border text-c24-navy hover:border-c24-teal hover:bg-c24-teal-light",
      )}
    >
      {children}
    </button>
  );
}
