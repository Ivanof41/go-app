import { getCurrentUser } from "@/lib/current-user";
import { can } from "@/lib/permissions";
import { isSensorAccessibleByToken } from "@/lib/montajes/queries";

// El manual de un sensor se sirve con sesión (equipo) o con el token del enlace público
// del técnico — igual que las fotos de un ítem, pero acá el token tiene que corresponder
// a un montaje que realmente incluya ESE sensor entre sus ítems. Con sesión basta con ver
// Dispositivos o Montajes (el manual es documentación del fabricante, no datos internos).
export async function canAccessSensorManual(request: Request, sensorId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (user && (can(user, "dispositivos") || can(user, "montajes"))) return true;

  const token = new URL(request.url).searchParams.get("token");
  if (!token) return false;
  return isSensorAccessibleByToken(sensorId, token);
}
