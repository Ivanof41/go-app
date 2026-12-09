"use client";

import { createElement, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Pencil, Plus } from "lucide-react";
import {
  SENSOR_TYPE_FAMILIES,
  getSensorTypeFamily,
  getSensorTypeIcon,
  getSensorTypeLabel,
} from "@/lib/inventario/sensor-types";
import { formatEuro } from "@/lib/inventario/format";
import { TOP_ROW, huecoLabel } from "@/lib/inventario/shelves";
import { renameZoneRowAction } from "@/app/(protected)/inventario/zonas/actions";
import { clsx } from "@/lib/clsx";

export type ShelfItem = {
  id: string;
  zoneId: string;
  row: number;
  kind: "sensor" | "accessory";
  itemId: string;
  itemName: string;
  itemType: string;
  technology: string | null;
  quantity: number;
  purchasePrice: number | null;
  salePrice: number | null;
  accessoriesCost: number;
  accessoriesSale: number;
};

export type ShelfZone = {
  id: string;
  name: string;
  location: string | null;
  furniture: string | null;
  rows: number;
  hasTop: boolean;
  rowLabels: string[] | null;
  stock: ShelfItem[];
};

const DRAG_TYPE = "application/x-c24-stock-item";

// Agrupa las zonas en muebles: las que comparten `furniture` van juntas (en su orden de
// zona) y cada zona sin mueble es un mueble de un solo módulo.
export function groupByFurniture(zones: ShelfZone[]): { key: string; title: string | null; modules: ShelfZone[] }[] {
  const groups: { key: string; title: string | null; modules: ShelfZone[] }[] = [];
  for (const zone of zones) {
    const name = zone.furniture?.trim();
    const existing = name ? groups.find((g) => g.title === name) : undefined;
    if (existing) existing.modules.push(zone);
    else groups.push({ key: name ? `f-${name}` : `z-${zone.id}`, title: name || null, modules: [zone] });
  }
  return groups;
}

// Leyenda de colores: solo las categorías que de verdad hay en stock.
export function ShelfLegend({ zones }: { zones: ShelfZone[] }) {
  const present = new Set(zones.flatMap((z) => z.stock.map((s) => getSensorTypeFamily(s.itemType).key)));
  const families = SENSOR_TYPE_FAMILIES.filter((f) => present.has(f.key));
  if (families.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {families.map((f) => (
        <span key={f.key} className="flex items-center gap-1.5 text-xs text-c24-text-muted">
          <span className={clsx("h-2.5 w-2.5 rounded-full", f.dot)} />
          {f.label}
        </span>
      ))}
    </div>
  );
}

// Dibujo de un mueble: los módulos van uno al lado del otro en una grilla compartida para
// que las baldas de todos queden a la misma altura aunque un hueco tenga más cajas que
// otro (la fila entera crece). Arriba va la parte de arriba (si algún módulo la tiene),
// después las baldas y al final las patas.
export function Shelving({
  title,
  modules,
  onOpenHueco,
  onMoveItem,
}: {
  title: string | null;
  modules: ShelfZone[];
  onOpenHueco: (zone: ShelfZone, row: number) => void;
  onMoveItem: (stockId: string, zoneId: string, row: number) => void;
}) {
  const anyTop = modules.some((m) => m.hasTop);
  const maxRows = Math.max(...modules.map((m) => m.rows));
  const levels = [...(anyTop ? [TOP_ROW] : []), ...Array.from({ length: maxRows }, (_, i) => i)];

  return (
    <section className="w-fit max-w-full">
      {/* Siempre se reserva la línea del título (vacía si el mueble no tiene nombre) para
          que todos los muebles de la fila empiecen a la misma altura. */}
      <h2 className="mb-2 min-h-5 text-sm font-semibold text-c24-navy">{title}</h2>
      <div className="overflow-x-auto rounded-lg bg-c24-navy/[0.06] px-5 pt-4 pb-3">
        <div
          className="grid gap-x-3"
          style={{ gridTemplateColumns: `repeat(${modules.length}, minmax(240px, 300px))` }}
        >
          {modules.map((zone) => (
            <ModuleHeader key={zone.id} zone={zone} />
          ))}

          {levels.map((row) =>
            modules.map((zone) => {
              const exists = row === TOP_ROW ? zone.hasTop : row < zone.rows;
              const key = `${zone.id}-${row}`;
              if (!exists) {
                // Módulo sin parte de arriba: igual se dibuja la tabla superior del mueble.
                return row === TOP_ROW ? (
                  <div key={key} className="flex flex-col justify-end">
                    <ShelfBoard />
                  </div>
                ) : (
                  <div key={key} />
                );
              }
              return (
                <Hueco
                  key={key}
                  zone={zone}
                  row={row}
                  items={zone.stock.filter((s) => s.row === row)}
                  onOpen={() => onOpenHueco(zone, row)}
                  onDropItem={(stockId) => onMoveItem(stockId, zone.id, row)}
                />
              );
            }),
          )}

          {modules.map((zone) => (
            <div key={`${zone.id}-legs`} className="flex h-4 justify-between">
              <span className="w-1.5 rounded-b-sm bg-white shadow-sm ring-1 ring-black/5" />
              <span className="w-1.5 rounded-b-sm bg-white shadow-sm ring-1 ring-black/5" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ModuleHeader({ zone }: { zone: ShelfZone }) {
  const totalCost = zone.stock.reduce((sum, s) => sum + ((s.purchasePrice ?? 0) + s.accessoriesCost) * s.quantity, 0);
  const totalSale = zone.stock.reduce((sum, s) => sum + ((s.salePrice ?? 0) + s.accessoriesSale) * s.quantity, 0);
  const units = zone.stock.reduce((sum, s) => sum + s.quantity, 0);

  return (
    <div className="mb-2 min-w-0">
      <p className="truncate text-sm font-semibold text-c24-navy">{zone.name}</p>
      <p className="truncate text-xs text-c24-text-muted">
        {units} uds · Costo {formatEuro(totalCost)} · Venta {formatEuro(totalSale)}
      </p>
    </div>
  );
}

// Tabla de la balda: blanca con un rayado fino que recuerda a la rejilla metálica.
function ShelfBoard() {
  return (
    <div
      className="h-2.5 rounded-sm bg-white shadow-[0_2px_3px_rgba(0,60,91,0.12)] ring-1 ring-black/5"
      style={{
        backgroundImage:
          "repeating-linear-gradient(90deg, rgba(0,60,91,0.10) 0 1px, transparent 1px 7px)",
      }}
    />
  );
}

function Hueco({
  zone,
  row,
  items,
  onOpen,
  onDropItem,
}: {
  zone: ShelfZone;
  row: number;
  items: ShelfItem[];
  onOpen: () => void;
  onDropItem: (stockId: string) => void;
}) {
  const [dropTarget, setDropTarget] = useState(false);
  const isTop = row === TOP_ROW;

  return (
    <div className="flex flex-col">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onOpen();
          }
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (!dropTarget) setDropTarget(true);
        }}
        onDragLeave={(e) => {
          // Solo al salir del hueco de verdad, no al pasar por encima de una caja hija.
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(false);
        }}
        onDrop={(e) => {
          setDropTarget(false);
          const stockId = e.dataTransfer.getData(DRAG_TYPE);
          if (!stockId) return;
          e.preventDefault();
          onDropItem(stockId);
        }}
        className={clsx(
          "group relative flex min-h-24 cursor-pointer flex-col gap-1.5 px-2.5 pt-1.5 pb-1.5 outline-none transition",
          // Los laterales del mueble: la parte de arriba queda por encima de ellos.
          !isTop && "border-x-[6px] border-white shadow-[0_0_0_1px_rgba(0,60,91,0.08)]",
          dropTarget ? "bg-c24-teal/15" : "hover:bg-white/50 focus-visible:bg-white/50",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <HuecoLabel zone={zone} row={row} />
          <Plus
            className="h-3.5 w-3.5 shrink-0 text-c24-text-muted opacity-0 transition group-hover:opacity-100"
            strokeWidth={2}
            aria-hidden
          />
        </div>
        <div className="flex flex-1 flex-wrap content-end items-end gap-1.5">
          {items.map((item) => (
            <ItemBox key={item.id} item={item} />
          ))}
          {items.length === 0 && (
            <span className="pb-1 text-xs text-c24-text-muted/60 opacity-0 transition group-hover:opacity-100">
              Vacío · clic para añadir
            </span>
          )}
        </div>
      </div>
      <ShelfBoard />
    </div>
  );
}

function HuecoLabel({ zone, row }: { zone: ShelfZone; row: number }) {
  const label = row >= 0 ? (zone.rowLabels?.[row] ?? "") : "";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(label);
  const [, startTransition] = useTransition();
  const display = huecoLabel(zone, row);

  function handleSave() {
    setEditing(false);
    const trimmed = value.trim();
    if (trimmed === label) return;
    startTransition(async () => {
      const formData = new FormData();
      formData.set("zoneId", zone.id);
      formData.set("row", String(row));
      formData.set("label", trimmed);
      await renameZoneRowAction(undefined, formData);
    });
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setValue(label);
            setEditing(false);
          }
        }}
        placeholder={`Balda ${row + 1}`}
        maxLength={60}
        className="w-28 rounded border border-c24-teal bg-white px-1.5 py-0.5 text-[11px] text-c24-navy outline-none"
      />
    );
  }

  if (row === TOP_ROW) {
    return <span className="text-[11px] font-semibold tracking-wide text-c24-text-muted uppercase">{display}</span>;
  }

  return (
    <button
      type="button"
      title="Renombrar balda"
      onClick={(e) => {
        e.stopPropagation();
        setValue(label);
        setEditing(true);
      }}
      className="group/label flex min-w-0 items-center gap-1 text-[11px] font-semibold tracking-wide text-c24-text-muted uppercase hover:text-c24-navy"
    >
      <span className="truncate">{display}</span>
      <Pencil className="h-2.5 w-2.5 shrink-0 opacity-0 group-hover/label:opacity-100" strokeWidth={2} />
    </button>
  );
}

const LABEL_MAX = 28; // ~2 líneas de la caja
const TOKEN_MAX = 15; // lo que cabe en una línea

// Parte reconocible del nombre, sin "…": el modelo (lo que va antes de " · ") o, si el
// nombre no tiene modelo, sus primeras palabras. Se arma palabra a palabra hasta que no
// quepa más, y un código demasiado largo para una línea se corta por un guion o una
// barra, no a mitad de carácter:
//   "SDM630MCT LoRaWAN · Contador eléctrico trifásico" → "SDM630MCT LoRaWAN"
//   "ESCT-T24-150A/5A Transformador de corriente Toroidal" → "ESCT-T24-150A"
//   "Alimentador enchufable 12 V 1 A" → "Alimentador enchufable 12 V"
// El nombre completo va en el tooltip.
export function shortLabel(name: string) {
  const base = name.split(" · ")[0].replace(/\s*\([^)]*\)/g, "").trim() || name;
  let label = "";
  for (const raw of base.split(/\s+/)) {
    let word = raw;
    if (word.length > TOKEN_MAX) {
      const cut = Math.max(...["-", "/", "."].map((sep) => word.lastIndexOf(sep, TOKEN_MAX)));
      word = word.slice(0, cut > 0 ? cut : TOKEN_MAX);
    }
    const next = label ? `${label} ${word}` : word;
    if (next.length > LABEL_MAX) break;
    label = next;
    if (word !== raw) break; // se cortó un código: lo que sigue ya no aporta
  }
  // Sin palabras de enlace colgando al final ("Conversor RS485 a" → "Conversor RS485").
  label = label.replace(/(\s+(a|al|de|del|y|e|o|con|para|en|la|el|los|las))+$/i, "");
  return label || base.slice(0, TOKEN_MAX);
}

function ItemBox({ item }: { item: ShelfItem }) {
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const family = getSensorTypeFamily(item.itemType);
  const subtitle = item.technology ?? (item.kind === "accessory" ? "Accesorio" : null);

  function handleEnter() {
    const box = ref.current?.getBoundingClientRect();
    if (box) setTooltipPos({ top: box.top - 6, left: box.left + box.width / 2 });
    setHovered(true);
  }

  return (
    <>
      {/* Todas las cajas miden lo mismo (124×60): arriba ícono + tecnología, abajo el
          nombre corto en hasta 2 líneas. El color sale de la categoría del ítem. div y no
          <button>: Firefox no deja arrastrar botones. El clic sube hasta el hueco y abre
          su modal. */}
      <div
        ref={ref}
        draggable
        onMouseEnter={handleEnter}
        onMouseLeave={() => setHovered(false)}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, item.id);
          e.dataTransfer.effectAllowed = "move";
          setHovered(false);
          setDragging(true);
        }}
        onDragEnd={() => setDragging(false)}
        className={clsx(
          "relative flex h-[60px] w-[124px] shrink-0 cursor-grab flex-col gap-1 rounded-md border px-2 pt-1.5 pb-1 shadow-[0_1px_0_rgba(0,0,0,0.08)] transition hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing",
          family.box,
          dragging && "opacity-40",
        )}
      >
        <div className="flex h-4 items-center gap-1.5 pr-3">
          {createElement(getSensorTypeIcon(item.itemType), { className: "h-3.5 w-3.5 shrink-0", strokeWidth: 2 })}
          {subtitle && (
            <span className="overflow-hidden text-[10px] font-medium whitespace-nowrap opacity-75">{subtitle}</span>
          )}
        </div>
        <span className="h-[28px] overflow-hidden text-[11px] leading-[14px] font-semibold break-words">
          {shortLabel(item.itemName)}
        </span>
        <span className="absolute -top-2 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-c24-navy px-1 text-[10px] font-semibold text-white">
          {item.quantity}
        </span>
      </div>

      {tooltipPos &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            style={{
              top: tooltipPos.top,
              left: tooltipPos.left,
              transform: `translate(-50%, ${hovered ? "-100%" : "-90%"})`,
            }}
            className={clsx(
              "pointer-events-none fixed z-50 flex flex-col items-center whitespace-nowrap rounded-md bg-c24-navy px-2.5 py-1.5 text-xs font-medium text-white shadow-lg transition-all duration-150",
              hovered ? "opacity-100" : "opacity-0",
            )}
          >
            <span>{item.itemName}</span>
            <span className="text-[11px] font-normal text-white/70">
              {[getSensorTypeLabel(item.itemType), item.technology, item.kind === "accessory" ? "Accesorio" : null]
                .filter(Boolean)
                .join(" · ")}{" "}
              — {item.quantity} uds
            </span>
          </span>,
          document.body,
        )}
    </>
  );
}
