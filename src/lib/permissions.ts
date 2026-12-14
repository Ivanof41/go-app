// Roles y permisos. Sin dependencias de servidor a propósito: lo usan tanto las
// comprobaciones del servidor (lib/authz.ts) como el menú y los botones en el cliente.
//
// - admin: acceso a todo, incluida la gestión de usuarios. Sus `permissions` se ignoran.
// - user (instalador): solo lo que el admin le dé por sección, con nivel "view" o "edit".
//   En Montajes, además, solo ve los montajes que tiene asignados.

export type Role = "admin" | "user";
export type Level = "none" | "view" | "edit";
export type Section = "dashboard" | "dispositivos" | "stock" | "montajes";
export type Permissions = Partial<Record<Section, Level>>;

export type PermissionSubject = { role: string; permissions: Permissions | null };

export const SECTIONS: { key: Section; label: string; href: string; levels: Level[]; hint: string }[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", levels: ["none", "view"], hint: "Resumen y mapa de montajes" },
  {
    key: "dispositivos",
    label: "Dispositivos",
    href: "/inventario/sensores",
    levels: ["none", "view", "edit"],
    hint: "Catálogo de sensores y accesorios",
  },
  { key: "stock", label: "Stock", href: "/inventario/zonas", levels: ["none", "view", "edit"], hint: "Estanterías y unidades" },
  {
    key: "montajes",
    label: "Montajes",
    href: "/montajes",
    levels: ["none", "view", "edit"],
    hint: "Solo los montajes que tenga asignados",
  },
];

export const LEVEL_LABELS: Record<Level, string> = { none: "Sin acceso", view: "Ver", edit: "Editar" };

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 };

export function isAdmin(user: PermissionSubject | null | undefined): boolean {
  return user?.role === "admin";
}

export function levelFor(user: PermissionSubject | null | undefined, section: Section): Level {
  if (!user) return "none";
  if (isAdmin(user)) return "edit";
  const level = user.permissions?.[section] ?? "none";
  // Un valor raro guardado a mano en el jsonb no da acceso.
  return level in RANK ? level : "none";
}

export function can(user: PermissionSubject | null | undefined, section: Section, level: "view" | "edit" = "view") {
  return RANK[levelFor(user, section)] >= RANK[level];
}

// Primera página a la que puede entrar: a donde va tras el login o si abre algo sin
// permiso. Ajustes (su perfil) siempre está disponible, así nunca se queda sin salida.
export function homePath(user: PermissionSubject | null | undefined): string {
  return SECTIONS.find((s) => can(user, s.key))?.href ?? "/ajustes";
}

// Limpia lo que llega del formulario de usuarios: solo secciones y niveles conocidos, y
// solo los niveles que admite cada sección (el Dashboard no tiene "editar").
export function sanitizePermissions(input: Record<string, unknown>): Permissions {
  const out: Permissions = {};
  for (const section of SECTIONS) {
    const value = input[section.key];
    if (typeof value === "string" && section.levels.includes(value as Level) && value !== "none") {
      out[section.key] = value as Level;
    }
  }
  return out;
}
