import { getCurrentUser } from "@/lib/current-user";
import { montajeItemDenied } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { isItemAccessibleByToken } from "@/lib/montajes/queries";

// Las fotos de un ítem (referencia y de instalación) se sirven con sesión (Gestión/
// Instalación autenticadas) o con el token del enlace público del técnico — nunca con
// las dos sueltas: si no hay sesión, el token tiene que ser justo el del montaje dueño
// de ESE ítem, no de cualquier otro. Con sesión hace falta además acceso a Montajes y,
// si es un instalador, que el montaje esté asignado a él.
export async function canAccessMontajeItemPhoto(request: Request, itemId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (user && can(user, "montajes") && !(await montajeItemDenied(user, itemId))) return true;

  const token = new URL(request.url).searchParams.get("token");
  if (!token) return false;
  return isItemAccessibleByToken(itemId, token);
}
