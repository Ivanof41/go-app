"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, type LucideIcon } from "lucide-react";
import { clsx } from "@/lib/clsx";

type IconOption = { value: string; label: string; icon: LucideIcon };

// Modo iconOnly: se usa para clasificar por tipo/ícono (Sensor, Accesorio), donde el
// nombre es ruido y el ícono solo, con tooltip, alcanza. Es una franja de íconos siempre
// visible (sin desplegable) — con ~20 opciones fijas no vale la pena esconderlas detrás
// de un click, se ven y se eligen de una. Para elegir UNA instancia entre varias (ej. el
// selector de producto de BaldaModal) el nombre es la única forma de distinguirlas, así
// que ese caso deja iconOnly en false (default) y conserva el desplegable con etiqueta.
export function IconSelect({
  id,
  options,
  value,
  onChange,
  iconOnly,
  searchable,
}: {
  id?: string;
  options: readonly IconOption[];
  value: string;
  onChange: (value: string) => void;
  iconOnly?: boolean;
  // Buscador arriba del desplegable, para listas largas (p. ej. los ~80 sensores en
  // "Agregar stock"). Solo aplica al modo con etiqueta.
  searchable?: boolean;
}) {
  if (iconOnly) {
    return (
      <div id={id} className="flex flex-wrap gap-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            title={o.label}
            aria-label={o.label}
            onClick={() => onChange(o.value)}
            className={clsx(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition",
              o.value === value
                ? "border-c24-teal bg-c24-teal-light text-c24-navy"
                : "border-c24-border text-c24-navy hover:bg-c24-teal-light/60",
            )}
          >
            <o.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={o.value === value ? 2 : 1.75} />
          </button>
        ))}
      </div>
    );
  }

  return <LabeledIconSelect id={id} options={options} value={value} onChange={onChange} searchable={searchable} />;
}

const PANEL_MAX_HEIGHT = 288;

// Sin tildes ni mayúsculas: "caudalimetro" encuentra "Caudalímetro".
function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function LabeledIconSelect({
  id,
  options,
  value,
  onChange,
  searchable,
}: {
  id?: string;
  options: readonly IconOption[];
  value: string;
  onChange: (value: string) => void;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [position, setPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[options.length - 1];

  // Todas las palabras tienen que aparecer, en cualquier orden: "rut 4g" encuentra
  // "RUT200 · Router industrial 4G".
  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return options;
    return options.filter((o) => {
      const label = normalize(o.label);
      return words.every((w) => label.includes(w));
    });
  }, [options, query]);

  useEffect(() => {
    if (open) panelRef.current?.querySelector("[data-selected]")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  useEffect(() => {
    if (open && searchable) panelRef.current?.querySelector("[data-highlighted]")?.scrollIntoView({ block: "nearest" });
  }, [open, searchable, highlighted]);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;

    function onDocMouseDown(e: MouseEvent) {
      if (triggerRef.current?.contains(e.target as Node) || panelRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    // En fase de captura y cortando la propagación: Escape cierra solo el desplegable,
    // no también el Modal que lo contiene (que escucha Escape en document).
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
    function onScroll(e: Event) {
      if (panelRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }

    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  function handleToggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const box = triggerRef.current?.getBoundingClientRect();
    if (box) {
      // Se abre hacia abajo salvo que no quepa y arriba haya más sitio (p. ej. un campo
      // cerca del borde inferior de un modal); en ambos casos la altura se recorta al
      // espacio visible para que el panel nunca quede cortado por el borde de la pantalla.
      const gap = 6;
      const margin = 12;
      const below = window.innerHeight - box.bottom - gap - margin;
      const above = box.top - gap - margin;
      const openUp = below < PANEL_MAX_HEIGHT && above > below;
      setPosition({
        ...(openUp ? { bottom: window.innerHeight - box.top + gap } : { top: box.bottom + gap }),
        left: box.left,
        width: box.width,
        maxHeight: Math.min(PANEL_MAX_HEIGHT, openUp ? above : below),
      });
    }
    setQuery("");
    setHighlighted(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center gap-2.5 rounded-md border border-c24-border bg-white px-3 py-2.5 text-sm text-c24-navy outline-none transition focus:border-c24-teal focus:ring-2 focus:ring-c24-teal/30"
      >
        <selected.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
        <span className="flex-1 text-left">{selected.label}</span>
        <ChevronDown
          className={clsx("h-4 w-4 shrink-0 text-c24-text-muted transition-transform", open && "rotate-180")}
        />
      </button>

      {open &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          // z-[1200], no z-50: el panel se porta a document.body, y dentro de un Modal
          // (z-[1100]) quedaba detrás del modal — mismo criterio que Tooltip.
          <div
            ref={panelRef}
            style={position}
            className="fixed z-[1200] flex flex-col overflow-hidden rounded-md border border-c24-border bg-white shadow-lg"
          >
            {searchable && (
              <div className="relative shrink-0 border-b border-c24-border p-2">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4.5 h-4 w-4 -translate-y-1/2 text-c24-text-muted"
                  strokeWidth={1.75}
                />
                <input
                  autoFocus
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlighted(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setHighlighted((h) => Math.min(h + 1, filtered.length - 1));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setHighlighted((h) => Math.max(h - 1, 0));
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      const option = filtered[highlighted];
                      if (option) choose(option.value);
                    }
                  }}
                  placeholder="Buscar…"
                  aria-label="Buscar"
                  className="w-full rounded-md border border-c24-border bg-white py-2 pr-3 pl-8 text-sm text-c24-navy outline-none placeholder:text-c24-text-muted/60 focus:border-c24-teal focus:ring-2 focus:ring-c24-teal/30"
                />
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto py-1">
              {filtered.map((o, i) => (
                <button
                  key={o.value}
                  type="button"
                  data-selected={o.value === value || undefined}
                  data-highlighted={(searchable && i === highlighted) || undefined}
                  onMouseEnter={() => searchable && setHighlighted(i)}
                  onClick={() => choose(o.value)}
                  className={clsx(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition",
                    o.value === value ? "font-medium text-c24-navy" : "text-c24-navy",
                    // Con buscador se resalta solo la fila activa (la que elige Enter, que
                    // sigue al ratón y a las flechas); sin él, la opción seleccionada.
                    (searchable ? i === highlighted : o.value === value)
                      ? "bg-c24-teal-light"
                      : "hover:bg-c24-teal-light/60",
                  )}
                >
                  <o.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={o.value === value ? 2 : 1.75} />
                  {o.label}
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="px-3 py-3 text-center text-sm text-c24-text-muted">
                  Nada coincide con &ldquo;{query}&rdquo;
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
