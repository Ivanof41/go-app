"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { clsx } from "@/lib/clsx";
import { setMontajeAssigneesAction } from "@/app/(protected)/montajes/actions";

export type AssignableUser = { id: string; name: string; email: string };

// Elegir qué instaladores ven este montaje (solo admin). Solo aparecen usuarios activos
// con rol Usuario: el admin ya ve todos los montajes sin necesidad de asignarse.
export function AssigneesModal({
  montajeId,
  users,
  selected,
  onClose,
}: {
  montajeId: string;
  users: AssignableUser[];
  selected: string[];
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set(selected));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle(id: string) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await setMontajeAssigneesAction({ montajeId, userIds: [...chosen] });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal onClose={onClose}>
      <h2 className="text-lg font-semibold text-c24-navy">Instaladores asignados</h2>
      <p className="mt-1 text-sm text-c24-text-muted">
        Solo los instaladores asignados verán este montaje (con lo que les permita su usuario).
      </p>

      {users.length === 0 ? (
        <p className="mt-4 rounded-md bg-c24-teal-light/50 px-3 py-2.5 text-sm text-c24-navy">
          Todavía no hay instaladores. Créalos desde <span className="font-medium">Usuarios</span>.
        </p>
      ) : (
        <ul className="mt-4 flex max-h-80 flex-col gap-1.5 overflow-y-auto">
          {users.map((user) => {
            const on = chosen.has(user.id);
            return (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => toggle(user.id)}
                  aria-pressed={on}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition",
                    on ? "border-c24-teal bg-c24-teal-light" : "border-c24-border hover:bg-c24-teal-light/50",
                  )}
                >
                  <span
                    className={clsx(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                      on ? "border-c24-navy bg-c24-navy text-white" : "border-c24-border bg-white",
                    )}
                  >
                    {on && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-c24-navy">{user.name}</span>
                    <span className="block truncate text-xs text-c24-text-muted">{user.email}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p className="mt-3 rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="ghost" fullWidth={false} onClick={onClose} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" fullWidth={false} onClick={handleSave} disabled={isPending || users.length === 0}>
          {isPending ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </Modal>
  );
}
