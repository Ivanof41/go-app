"use client";

import { createElement, useRef, useState, useTransition } from "react";
import { GripVertical, Minus, Plus, Trash2, Undo2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { IconSelect } from "@/components/ui/IconSelect";
import { getSensorTypeFamily, getSensorTypeIcon, getSensorTypeLabel } from "@/lib/inventario/sensor-types";
import {
  MAX_SLOTS,
  huecoLabel,
  newSlotId,
  resolveSlot,
  slotsFor,
  type ShelfSlot,
} from "@/lib/inventario/shelves";
import { saveBaldaAction } from "@/app/(protected)/inventario/zonas/actions";
import { shortLabel, type ShelfItem, type ShelfZone } from "@/components/inventario/Shelving";
import { clsx } from "@/lib/clsx";

type ItemOption = { id: string; name: string; type: string };
type Kind = "sensor" | "accessory";

type Entry = {
  key: string;
  id?: string; // fila existente de sensor_stock; sin id = alta nueva
  kind: Kind;
  itemId: string;
  itemName: string;
  itemType: string;
  technology: string | null;
  quantity: number;
  slot: string;
  removed: boolean;
};

const DRAG_TYPE = "application/x-c24-balda-entry";
const MIN_SLOT_SIZE = 0.3;

// "Zoom" sobre una balda: la balda dibujada en grande donde se divide en casillas (con
// ancho ajustable arrastrando los tabiques), se colocan los productos arrastrándolos de
// una casilla a otra y se cambian cantidades, se quitan o se añaden. Nada se guarda hasta
// pulsar "Guardar", y entonces va todo junto en una transacción (saveBaldaAction).
export function BaldaModal({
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
  const [slots, setSlots] = useState<ShelfSlot[]>(() => slotsFor(zone.shelfSlots, row));
  const [entries, setEntries] = useState<Entry[]>(() => {
    const initialSlots = slotsFor(zone.shelfSlots, row);
    return items.map((i) => ({
      key: i.id,
      id: i.id,
      kind: i.kind,
      itemId: i.itemId,
      itemName: i.itemName,
      itemType: i.itemType,
      technology: i.technology,
      quantity: i.quantity,
      slot: resolveSlot(initialSlots, i.slot),
      removed: false,
    }));
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startSave] = useTransition();
  const shelfRef = useRef<HTMLDivElement>(null);

  const canSensor = sensorOptions.length > 0;
  const canAccessory = accessoryOptions.length > 0;
  const [kind, setKind] = useState<Kind>(canSensor ? "sensor" : "accessory");
  const optionsForKind = kind === "sensor" ? sensorOptions : accessoryOptions;
  const [newItemId, setNewItemId] = useState(optionsForKind[0]?.id ?? "");
  const [newQuantity, setNewQuantity] = useState("1");
  const [newSlot, setNewSlot] = useState(slots[0].id);

  const total = entries.reduce((sum, e) => (e.removed ? sum : sum + e.quantity), 0);
  const targetSlot = resolveSlot(slots, newSlot);

  function updateEntry(key: string, patch: Partial<Entry>) {
    setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  }

  function moveEntry(key: string, slot: string) {
    setEntries((prev) => {
      const moving = prev.find((e) => e.key === key);
      if (!moving || moving.slot === slot) return prev;
      // Si en la casilla destino ya está ese producto, se suman (una vez por casilla).
      const twin = prev.find(
        (e) => e.key !== key && !e.removed && e.slot === slot && e.kind === moving.kind && e.itemId === moving.itemId,
      );
      if (twin && !moving.removed) {
        return prev
          .map((e) => (e.key === twin.key ? { ...e, quantity: e.quantity + moving.quantity } : e))
          .flatMap((e) => (e.key !== key ? [e] : e.id ? [{ ...e, removed: true }] : []));
      }
      return prev.map((e) => (e.key === key ? { ...e, slot } : e));
    });
  }

  function addSlot() {
    if (slots.length >= MAX_SLOTS) return;
    const avg = slots.reduce((sum, s) => sum + s.size, 0) / slots.length;
    setSlots((prev) => [...prev, { id: newSlotId(), label: "", size: avg }]);
  }

  function removeSlot(id: string) {
    const index = slots.findIndex((s) => s.id === id);
    const fallback = slots[index === 0 ? 1 : index - 1];
    if (!fallback) return;
    // Lo que había en la casilla pasa a la vecina (izquierda, o derecha si era la primera).
    setEntries((prev) => {
      let next = prev;
      for (const e of prev.filter((x) => x.slot === id)) {
        next = next.map((x) => (x.key === e.key ? { ...x, slot: fallback.id } : x));
      }
      return mergeTwins(next);
    });
    setSlots((prev) => prev.filter((s) => s.id !== id));
  }

  // Arrastrar el tabique entre dos casillas cambia el ancho de ambas (el total no cambia).
  function startResize(index: number, e: React.PointerEvent) {
    e.preventDefault();
    const shelf = shelfRef.current;
    if (!shelf) return;
    const startX = e.clientX;
    const width = shelf.getBoundingClientRect().width;
    const totalSize = slots.reduce((sum, s) => sum + s.size, 0);
    const left = slots[index].size;
    const right = slots[index + 1].size;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    function onMove(ev: PointerEvent) {
      const delta = ((ev.clientX - startX) / width) * totalSize;
      const nextLeft = Math.min(Math.max(left + delta, MIN_SLOT_SIZE), left + right - MIN_SLOT_SIZE);
      setSlots((prev) =>
        prev.map((s, i) =>
          i === index ? { ...s, size: nextLeft } : i === index + 1 ? { ...s, size: left + right - nextLeft } : s,
        ),
      );
    }
    function onUp() {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
    }
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  }

  function handleKindChange(next: Kind) {
    setKind(next);
    setNewItemId((next === "sensor" ? sensorOptions : accessoryOptions)[0]?.id ?? "");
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
    const twin = entries.find((e) => !e.removed && e.slot === targetSlot && e.kind === kind && e.itemId === option.id);
    if (twin) {
      updateEntry(twin.key, { quantity: twin.quantity + quantity });
    } else {
      setEntries((prev) => [
        ...prev,
        {
          key: `new-${Date.now()}`,
          kind,
          itemId: option.id,
          itemName: option.name,
          itemType: option.type,
          technology: null,
          quantity,
          slot: targetSlot,
          removed: false,
        },
      ]);
    }
    setNewQuantity("1");
  }

  function handleSave() {
    setError(null);
    startSave(async () => {
      const result = await saveBaldaAction({
        zoneId: zone.id,
        row,
        slots: slots.map((s) => ({ ...s, label: s.label.trim(), size: Math.round(s.size * 100) / 100 })),
        items: entries
          .filter((e) => e.id)
          .map((e) => ({ id: e.id!, slot: e.slot, quantity: e.removed ? null : e.quantity })),
        additions: entries
          .filter((e) => !e.id && !e.removed && e.quantity > 0)
          .map((e) => ({ kind: e.kind, itemId: e.itemId, quantity: e.quantity, slot: e.slot })),
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal onClose={onClose} size="full">
      <div className="flex items-start justify-between gap-4 border-b border-c24-border pb-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-c24-text-muted uppercase">{zone.name}</p>
          <h3 className="text-lg font-semibold text-c24-navy">{huecoLabel(zone, row)}</h3>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-sm text-c24-text-muted">
            Total: <span className="font-semibold text-c24-navy">{total}</span> uds
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-md p-1.5 text-c24-text-muted transition hover:bg-c24-teal-light hover:text-c24-navy"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-c24-text-muted">
          Arrastra las cajas entre casillas · Arrastra un tabique para cambiar el ancho · Clic en el nombre de una
          casilla para renombrarla
        </p>
        <Button
          type="button"
          variant="ghost"
          fullWidth={false}
          onClick={addSlot}
          disabled={slots.length >= MAX_SLOTS}
        >
          <Plus className="mr-1 inline h-4 w-4" strokeWidth={2} /> Añadir casilla
        </Button>
      </div>

      {/* La balda en grande: laterales blancos, casillas con tabiques y la tabla de rejilla. */}
      <div className="mt-3 rounded-lg bg-c24-navy/[0.06] px-4 pt-4">
        <div className="flex border-x-[14px] border-white shadow-[0_0_0_1px_rgba(0,60,91,0.08)]">
          <div ref={shelfRef} className="flex h-[340px] min-w-0 flex-1">
            {slots.map((slot, i) => (
              <div key={slot.id || "default"} className="flex min-w-0" style={{ flexGrow: slot.size, flexBasis: 0 }}>
                {i > 0 && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    title="Arrastra para cambiar el ancho"
                    onPointerDown={(e) => startResize(i - 1, e)}
                    className="group/divider flex w-3 shrink-0 cursor-col-resize touch-none items-center justify-center bg-white shadow-[0_0_0_1px_rgba(0,60,91,0.06)]"
                  >
                    <span className="h-10 w-0.5 rounded-full bg-c24-navy/20 transition group-hover/divider:bg-c24-teal" />
                  </div>
                )}
                <SlotColumn
                  slot={slot}
                  index={i}
                  canRemove={slots.length > 1}
                  entries={entries.filter((e) => e.slot === slot.id)}
                  onRename={(label) => setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, label } : s)))}
                  onRemove={() => removeSlot(slot.id)}
                  onDropEntry={(key) => moveEntry(key, slot.id)}
                  onChangeQuantity={(key, quantity) => updateEntry(key, { quantity })}
                  onToggleRemoved={(entry) =>
                    entry.id
                      ? updateEntry(entry.key, { removed: !entry.removed })
                      : setEntries((prev) => prev.filter((e) => e.key !== entry.key))
                  }
                />
              </div>
            ))}
          </div>
        </div>
        <div
          className="h-4 rounded-sm bg-white shadow-[0_3px_4px_rgba(0,60,91,0.15)] ring-1 ring-black/5"
          style={{
            backgroundImage: "repeating-linear-gradient(90deg, rgba(0,60,91,0.10) 0 1px, transparent 1px 9px)",
          }}
        />
        <div className="flex h-4 justify-between px-0">
          <span className="w-3.5 bg-white shadow-sm ring-1 ring-black/5" />
          <span className="w-3.5 bg-white shadow-sm ring-1 ring-black/5" />
        </div>
      </div>

      {canSensor || canAccessory ? (
        <div className="mt-4 flex flex-col gap-3 rounded-lg bg-c24-teal-light/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-c24-navy">Añadir a la balda</h4>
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
                    {k === "sensor" ? "Dispositivo" : "Accesorio"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-72 flex-1">
              <IconSelect
                id="balda-item"
                searchable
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
            {slots.length > 1 && (
              <select
                aria-label="Casilla"
                value={targetSlot}
                onChange={(e) => setNewSlot(e.target.value)}
                className="rounded-md border border-c24-border bg-white px-3 py-2.5 text-sm text-c24-navy outline-none focus:border-c24-teal focus:ring-2 focus:ring-c24-teal/30"
              >
                {slots.map((s, i) => (
                  <option key={s.id || "default"} value={s.id}>
                    {s.label.trim() || `Casilla ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
            <Button type="button" variant="ghost" fullWidth={false} onClick={handleAdd} disabled={!newItemId} className="bg-white">
              + Añadir
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-c24-text-muted">
          Todavía no hay dispositivos ni accesorios registrados. Crea uno primero en Inventario → Dispositivos.
        </p>
      )}

      {error && <p className="mt-3 rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-c24-border pt-4">
        <span className="mr-auto text-xs text-c24-text-muted">Los cambios se aplican al pulsar Guardar.</span>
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

// Funde dos entradas del mismo producto que acaban en la misma casilla (p. ej. al borrar
// una casilla y pasar su contenido a la vecina).
function mergeTwins(entries: Entry[]): Entry[] {
  const result: Entry[] = [];
  for (const e of entries) {
    const twin = e.removed
      ? undefined
      : result.find((r) => !r.removed && r.slot === e.slot && r.kind === e.kind && r.itemId === e.itemId);
    if (twin) {
      twin.quantity += e.quantity;
      if (e.id) result.push({ ...e, removed: true });
    } else {
      result.push({ ...e });
    }
  }
  return result;
}

function SlotColumn({
  slot,
  index,
  canRemove,
  entries,
  onRename,
  onRemove,
  onDropEntry,
  onChangeQuantity,
  onToggleRemoved,
}: {
  slot: ShelfSlot;
  index: number;
  canRemove: boolean;
  entries: Entry[];
  onRename: (label: string) => void;
  onRemove: () => void;
  onDropEntry: (key: string) => void;
  onChangeQuantity: (key: string, quantity: number) => void;
  onToggleRemoved: (entry: Entry) => void;
}) {
  const [dropTarget, setDropTarget] = useState(false);
  const units = entries.reduce((sum, e) => (e.removed ? sum : sum + e.quantity), 0);

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!dropTarget) setDropTarget(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(false);
      }}
      onDrop={(e) => {
        setDropTarget(false);
        const key = e.dataTransfer.getData(DRAG_TYPE);
        if (!key) return;
        e.preventDefault();
        onDropEntry(key);
      }}
      className={clsx("flex min-w-0 flex-1 flex-col gap-2 p-2.5 transition", dropTarget && "bg-c24-teal/15")}
    >
      <div className="flex items-center gap-1">
        <input
          value={slot.label}
          onChange={(e) => onRename(e.target.value)}
          placeholder={`Casilla ${index + 1}`}
          maxLength={40}
          aria-label="Nombre de la casilla"
          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-semibold tracking-wide text-c24-navy uppercase outline-none placeholder:text-c24-text-muted hover:border-c24-border focus:border-c24-teal focus:bg-white"
        />
        <span className="shrink-0 text-[11px] text-c24-text-muted">{units} uds</span>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Quitar casilla"
            title="Quitar casilla (su contenido pasa a la de al lado)"
            className="shrink-0 rounded p-0.5 text-c24-text-muted transition hover:bg-c24-danger-light hover:text-c24-danger"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>
      {/* Columna con scroll y bloque interior con mt-auto: las cajas se apoyan en la tabla,
          pero si no caben se puede llegar a todas (con content-end la parte de arriba quedaría
          fuera del alcance del scroll). */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-2.5 pr-2">
        <div className="mt-auto flex flex-wrap gap-2">
          {entries.map((entry) => (
            <EntryCard
              key={entry.key}
              entry={entry}
              onChangeQuantity={(q) => onChangeQuantity(entry.key, q)}
              onToggleRemoved={() => onToggleRemoved(entry)}
            />
          ))}
          {entries.length === 0 && (
            <p className="w-full pb-2 text-center text-xs text-c24-text-muted/70">Suelta aquí una caja</p>
          )}
        </div>
      </div>
    </div>
  );
}

// Caja editable del modal: mismo color por categoría que en la estantería, con − / + y el
// número clicable para escribir la cantidad. Se arrastra desde cualquier parte salvo
// mientras se escribe la cantidad.
function EntryCard({
  entry,
  onChangeQuantity,
  onToggleRemoved,
}: {
  entry: Entry;
  onChangeQuantity: (quantity: number) => void;
  onToggleRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(entry.quantity));
  const [dragging, setDragging] = useState(false);
  const family = getSensorTypeFamily(entry.itemType);
  const subtitle = entry.technology ?? (entry.kind === "accessory" ? "Accesorio" : getSensorTypeLabel(entry.itemType));

  function commit() {
    setEditing(false);
    const n = Number(draft);
    if (Number.isInteger(n) && n >= 0) onChangeQuantity(n);
  }

  return (
    <div
      draggable={!editing && !entry.removed}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, entry.key);
        e.dataTransfer.effectAllowed = "move";
        setDragging(true);
      }}
      onDragEnd={() => setDragging(false)}
      title={entry.itemName}
      className={clsx(
        "relative flex h-[92px] min-w-0 shrink grow-0 basis-[150px] overflow-hidden flex-col gap-1 rounded-md border px-2 pt-1.5 pb-1.5 shadow-[0_1px_0_rgba(0,0,0,0.08)] transition",
        family.box,
        !entry.removed && !editing && "cursor-grab active:cursor-grabbing",
        entry.removed && "opacity-40",
        dragging && "opacity-40",
      )}
    >
      <div className="flex h-4 items-center gap-1">
        <GripVertical className="-ml-1 h-3.5 w-3.5 shrink-0 opacity-40" strokeWidth={2} />
        {createElement(getSensorTypeIcon(entry.itemType), { className: "h-3.5 w-3.5 shrink-0", strokeWidth: 2 })}
        <span className="overflow-hidden text-[10px] font-medium whitespace-nowrap opacity-75">{subtitle}</span>
        {!entry.id && <span className="ml-auto shrink-0 text-[9px] font-bold text-c24-teal-dark uppercase">nuevo</span>}
      </div>
      <span
        className={clsx(
          "h-[28px] overflow-hidden text-[11px] leading-[14px] font-semibold break-words",
          entry.removed && "line-through",
        )}
      >
        {shortLabel(entry.itemName)}
      </span>
      <div className="mt-auto flex items-center gap-1">
        <button
          type="button"
          aria-label="Restar una"
          disabled={entry.removed || entry.quantity <= 0}
          onClick={() => onChangeQuantity(entry.quantity - 1)}
          className="flex h-5 w-5 items-center justify-center rounded bg-white/70 transition hover:bg-white disabled:opacity-40"
        >
          <Minus className="h-3 w-3" strokeWidth={2.5} />
        </button>
        {editing ? (
          <input
            autoFocus
            type="number"
            min={0}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            className="h-5 w-12 rounded border border-c24-teal bg-white px-1 text-center text-xs font-semibold text-c24-navy outline-none"
          />
        ) : (
          <button
            type="button"
            disabled={entry.removed}
            title="Escribir la cantidad"
            onClick={() => {
              setDraft(String(entry.quantity));
              setEditing(true);
            }}
            className="h-5 min-w-8 rounded px-1 text-center text-xs font-bold transition hover:bg-white/70"
          >
            {entry.quantity}
          </button>
        )}
        <button
          type="button"
          aria-label="Sumar una"
          disabled={entry.removed}
          onClick={() => onChangeQuantity(entry.quantity + 1)}
          className="flex h-5 w-5 items-center justify-center rounded bg-white/70 transition hover:bg-white disabled:opacity-40"
        >
          <Plus className="h-3 w-3" strokeWidth={2.5} />
        </button>
        <button
          type="button"
          onClick={onToggleRemoved}
          aria-label={entry.removed ? "Deshacer" : "Quitar de la balda"}
          title={entry.removed ? "Deshacer" : "Quitar de la balda"}
          className="ml-auto flex h-5 w-5 items-center justify-center rounded transition hover:bg-white/70"
        >
          {entry.removed ? (
            <Undo2 className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
          )}
        </button>
      </div>
    </div>
  );
}
