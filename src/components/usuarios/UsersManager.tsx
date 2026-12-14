"use client";

import { useState } from "react";
import { Pencil, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { Tooltip } from "@/components/ui/Tooltip";
import { clsx } from "@/lib/clsx";
import { LEVEL_LABELS, SECTIONS, levelFor, type Permissions } from "@/lib/permissions";
import { UserModal } from "@/components/usuarios/UserModal";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  permissions: Permissions;
  active: boolean;
  avatar: string | null;
  montajeCount: number;
};

export function UsersManager({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  // null = cerrado; "new" = alta; un usuario = edición.
  const [editing, setEditing] = useState<UserRow | "new" | null>(null);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-c24-navy">Usuarios</h1>
          <p className="mt-1 text-sm text-c24-text-muted">
            Los administradores tienen acceso a todo. Los usuarios (instaladores) solo ven lo que les des.
          </p>
        </div>
        <Button type="button" fullWidth={false} onClick={() => setEditing("new")}>
          <Plus className="mr-1.5 inline h-4 w-4" strokeWidth={1.75} /> Nuevo usuario
        </Button>
      </div>

      <div className="-mx-3 mt-8 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-c24-border text-left text-c24-text-muted">
              <th className="px-3 py-2 font-medium">Usuario</th>
              <th className="px-3 py-2 font-medium">Rol</th>
              <th className="px-3 py-2 font-medium">Acceso</th>
              <th className="px-3 py-2 font-medium">Montajes asignados</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-c24-border">
            {users.map((user) => (
              <tr
                key={user.id}
                onClick={() => setEditing(user)}
                className={clsx("cursor-pointer transition hover:bg-c24-teal-light/50", !user.active && "opacity-60")}
              >
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar src={user.avatar} name={user.name} size="sm" />
                    <div className="min-w-0">
                      <p className="font-medium text-c24-navy">
                        {user.name}
                        {user.id === currentUserId && <span className="ml-1.5 text-xs text-c24-text-muted">(tú)</span>}
                      </p>
                      <p className="truncate text-xs text-c24-text-muted">{user.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  {user.role === "admin" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-c24-navy px-2 py-0.5 text-xs font-medium text-white">
                      <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} /> Admin
                    </span>
                  ) : (
                    <span className="inline-flex rounded-full bg-c24-teal-light px-2 py-0.5 text-xs font-medium text-c24-navy">
                      Usuario
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <AccessSummary user={user} />
                </td>
                <td className="px-3 py-2.5 text-c24-navy">{user.role === "admin" ? "Todos" : user.montajeCount}</td>
                <td className="px-3 py-2.5">
                  <span
                    className={clsx(
                      "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                      user.active ? "bg-c24-teal/20 text-c24-navy" : "bg-c24-border/60 text-c24-text-muted",
                    )}
                  >
                    {user.active ? "Activo" : "Desactivado"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <Tooltip label="Editar usuario">
                    <button
                      type="button"
                      aria-label="Editar usuario"
                      onClick={() => setEditing(user)}
                      className="inline-flex p-1.5 text-c24-text-muted hover:text-c24-navy"
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </Tooltip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <UserModal
          key={editing === "new" ? "new" : editing.id}
          user={editing === "new" ? null : editing}
          isSelf={editing !== "new" && editing.id === currentUserId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function AccessSummary({ user }: { user: UserRow }) {
  if (user.role === "admin") return <span className="text-c24-text-muted">Todo</span>;
  const granted = SECTIONS.map((s) => ({ ...s, level: levelFor(user, s.key) })).filter((s) => s.level !== "none");
  if (granted.length === 0) return <span className="text-c24-text-muted">Sin acceso (solo su perfil)</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {granted.map((s) => (
        <span
          key={s.key}
          className={clsx(
            "rounded px-1.5 py-0.5 text-xs",
            s.level === "edit" ? "bg-c24-navy/10 font-medium text-c24-navy" : "bg-c24-border/50 text-c24-navy",
          )}
        >
          {s.label} · {LEVEL_LABELS[s.level]}
        </span>
      ))}
    </div>
  );
}
