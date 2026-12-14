import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { montajeAssignees, montajeItems } from "@/db/schema";
import { getCurrentUser, type CurrentUser } from "@/lib/current-user";
import { can, homePath, isAdmin, type Section } from "@/lib/permissions";

// Comprobaciones de permisos del lado del servidor. Ocultar un botón en la UI es solo
// comodidad: lo que protege de verdad es que cada página, acción y ruta de la API pase
// por aquí.

// Páginas: sin sesión → login; sin permiso → su primera página permitida.
export async function requirePage(section: Section, level: "view" | "edit" = "view"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user, section, level)) redirect(homePath(user));
  return user;
}

export async function requireAdminPage(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect(homePath(user));
  return user;
}

type Authorized = { user: CurrentUser; error?: undefined } | { user?: undefined; error: string };

// Acciones: devuelven el error en vez de redirigir, para que el formulario lo muestre.
export async function authorize(section: Section, level: "view" | "edit" = "edit"): Promise<Authorized> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sesión expirada" };
  if (!can(user, section, level)) return { error: "No tienes permiso para hacer esto" };
  return { user };
}

export async function authorizeAdmin(): Promise<Authorized> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sesión expirada" };
  if (!isAdmin(user)) return { error: "Solo un administrador puede hacer esto" };
  return { user };
}

// Montajes: un usuario normal solo puede abrir/tocar los que tiene asignados.
export async function canAccessMontaje(user: CurrentUser, montajeId: string): Promise<boolean> {
  if (isAdmin(user)) return true;
  const [row] = await db
    .select({ montajeId: montajeAssignees.montajeId })
    .from(montajeAssignees)
    .where(and(eq(montajeAssignees.montajeId, montajeId), eq(montajeAssignees.userId, user.id)));
  return !!row;
}

// Para acciones sobre un montaje concreto: permiso de sección + asignación.
export async function authorizeMontaje(montajeId: string, level: "view" | "edit" = "edit"): Promise<Authorized> {
  const result = await authorize("montajes", level);
  if (!result.user) return result;
  if (!(await canAccessMontaje(result.user, montajeId))) return { error: "Este montaje no está asignado a ti" };
  return result;
}

// Variantes para usar dentro de una acción ya autorizada: devuelven el mensaje de error o
// null si puede seguir.
export async function montajeDenied(user: CurrentUser, montajeId: string): Promise<string | null> {
  return (await canAccessMontaje(user, montajeId)) ? null : "Este montaje no está asignado a ti";
}

export async function montajeItemDenied(user: CurrentUser, itemId: string): Promise<string | null> {
  if (isAdmin(user)) return null;
  const [item] = await db
    .select({ montajeId: montajeItems.montajeId })
    .from(montajeItems)
    .where(eq(montajeItems.id, itemId));
  if (!item) return null; // la propia acción responde "no existe"
  return montajeDenied(user, item.montajeId);
}
