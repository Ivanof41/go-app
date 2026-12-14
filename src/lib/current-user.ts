import { cache } from "react";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { Permissions } from "@/lib/permissions";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: Permissions;
  avatar: string | null;
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      permissions: users.permissions,
      active: users.active,
      avatar: users.avatar,
    })
    .from(users)
    .where(eq(users.id, session.user.id));

  // Se lee de la base en cada petición (no del token de sesión): si el admin cambia los
  // permisos o desactiva a alguien, vale desde el siguiente clic, sin esperar a que caduque
  // su sesión.
  if (!user || !user.active) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: user.permissions,
    avatar: user.avatar,
  };
});
