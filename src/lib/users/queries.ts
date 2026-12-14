import { and, asc, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { montajeAssignees, users } from "@/db/schema";

// Para la página Usuarios (solo admin). Nunca devuelve el hash de la contraseña.
export async function listUsers() {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      permissions: users.permissions,
      active: users.active,
      avatar: users.avatar,
      createdAt: users.createdAt,
      montajeCount: count(montajeAssignees.montajeId),
    })
    .from(users)
    .leftJoin(montajeAssignees, eq(montajeAssignees.userId, users.id))
    .groupBy(users.id)
    .orderBy(desc(users.active), asc(users.role), asc(users.name));
  return rows;
}

// Candidatos para asignar a un montaje: instaladores activos.
export async function listAssignableUsers() {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.role, "user"), eq(users.active, true)))
    .orderBy(asc(users.name));
}
