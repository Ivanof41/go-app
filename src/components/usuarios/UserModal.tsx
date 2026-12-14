"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { clsx } from "@/lib/clsx";
import { LEVEL_LABELS, SECTIONS, levelFor, type Level, type Permissions, type Role } from "@/lib/permissions";
import { saveUserAction } from "@/app/(protected)/usuarios/actions";
import type { UserRow } from "@/components/usuarios/UsersManager";

// Contraseña inicial legible para dictarla o mandarla: sin caracteres que se confunden
// (0/O, 1/l/I).
function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const values = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(values, (v) => chars[v % chars.length]).join("");
}

export function UserModal({ user, isSelf, onClose }: { user: UserRow | null; isSelf: boolean; onClose: () => void }) {
  const isNew = !user;
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState(isNew ? generatePassword() : "");
  const [showPassword, setShowPassword] = useState(isNew);
  const [role, setRole] = useState<Role>(user?.role ?? "user");
  const [active, setActive] = useState(user?.active ?? true);
  const [permissions, setPermissions] = useState<Permissions>(() =>
    Object.fromEntries(SECTIONS.map((s) => [s.key, user ? levelFor({ role: "user", permissions: user.permissions }, s.key) : "none"])),
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await saveUserAction({ id: user?.id, name, email, role, active, permissions, password });
      if (result.error) {
        setError(result.error);
        return;
      }
      onClose();
    });
  }

  return (
    <Modal onClose={onClose} size="lg">
      <h2 className="text-lg font-semibold text-c24-navy">{isNew ? "Nuevo usuario" : "Editar usuario"}</h2>

      <form
        className="mt-5 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          handleSave();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-c24-navy">
            Nombre
            <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={150} autoFocus={isNew} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-c24-navy">
            Email
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={255} />
          </label>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="user-password" className="text-sm font-medium text-c24-navy">
            {isNew ? "Contraseña inicial" : "Nueva contraseña"}
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="user-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isNew ? "" : "Déjala vacía para no cambiarla"}
                autoComplete="new-password"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-c24-text-muted hover:text-c24-navy"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <Button
              type="button"
              variant="ghost"
              fullWidth={false}
              onClick={() => {
                setPassword(generatePassword());
                setShowPassword(true);
              }}
            >
              <span className="flex items-center gap-1.5">
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} /> Generar
              </span>
            </Button>
          </div>
          <p className="text-xs text-c24-text-muted">
            Mínimo 8 caracteres. Pásasela al usuario: podrá cambiarla desde Ajustes.
          </p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-c24-navy">Rol</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <RoleOption
              selected={role === "admin"}
              disabled={isSelf}
              onSelect={() => setRole("admin")}
              icon={ShieldCheck}
              title="Administrador"
              text="Acceso a todo, incluida esta página."
            />
            <RoleOption
              selected={role === "user"}
              disabled={isSelf}
              onSelect={() => setRole("user")}
              icon={Wrench}
              title="Usuario"
              text="Instalador: solo lo que le actives abajo."
            />
          </div>
          {isSelf && <p className="text-xs text-c24-text-muted">No puedes cambiar tu propio rol.</p>}
        </fieldset>

        {role === "user" && (
          <div>
            <p className="mb-2 text-sm font-medium text-c24-navy">Acceso por sección</p>
            <div className="divide-y divide-c24-border rounded-md border border-c24-border">
              {SECTIONS.map((section) => (
                <div key={section.key} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-c24-navy">{section.label}</p>
                    <p className="text-xs text-c24-text-muted">{section.hint}</p>
                  </div>
                  <div className="flex rounded-md border border-c24-border p-0.5" role="radiogroup" aria-label={section.label}>
                    {section.levels.map((level: Level) => {
                      const on = (permissions[section.key] ?? "none") === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => setPermissions((prev) => ({ ...prev, [section.key]: level }))}
                          className={clsx(
                            "rounded px-3 py-1 text-xs font-medium transition",
                            on
                              ? level === "none"
                                ? "bg-c24-border text-c24-navy"
                                : "bg-c24-navy text-white"
                              : "text-c24-text-muted hover:text-c24-navy",
                          )}
                        >
                          {LEVEL_LABELS[level]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-c24-text-muted">
              En Montajes solo verá los que le asignes desde la ficha de cada montaje. Su perfil (Ajustes) siempre está
              disponible.
            </p>
          </div>
        )}

        {!isNew && (
          <label
            className={clsx(
              "flex items-start gap-3 rounded-md border border-c24-border px-3 py-2.5",
              isSelf ? "opacity-60" : "cursor-pointer",
            )}
          >
            <input
              type="checkbox"
              checked={active}
              disabled={isSelf}
              onChange={(e) => setActive(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-c24-navy"
            />
            <span>
              <span className="block text-sm font-medium text-c24-navy">Usuario activo</span>
              <span className="block text-xs text-c24-text-muted">
                Si lo desactivas no podrá entrar y su sesión abierta se cierra al momento. Se conserva su historial.
              </span>
            </span>
          </label>
        )}

        {error && <p className="rounded-md bg-c24-danger-light px-3 py-2 text-sm text-c24-danger">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-c24-border pt-4">
          <Button type="button" variant="ghost" fullWidth={false} onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="submit" fullWidth={false} disabled={isPending}>
            {isPending ? "Guardando…" : isNew ? "Crear usuario" : "Guardar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RoleOption({
  selected,
  disabled,
  onSelect,
  icon: Icon,
  title,
  text,
}: {
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  icon: typeof ShieldCheck;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={clsx(
        "flex items-start gap-3 rounded-md border px-3 py-2.5 text-left transition disabled:cursor-not-allowed",
        selected ? "border-c24-teal bg-c24-teal-light" : "border-c24-border hover:bg-c24-teal-light/50",
        disabled && !selected && "opacity-50",
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-c24-navy" strokeWidth={1.75} />
      <span>
        <span className="block text-sm font-medium text-c24-navy">{title}</span>
        <span className="block text-xs text-c24-text-muted">{text}</span>
      </span>
    </button>
  );
}
