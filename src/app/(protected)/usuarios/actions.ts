"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authorizeAdmin } from "@/lib/authz";
import { hashPassword } from "@/lib/password";
import { sanitizePermissions } from "@/lib/permissions";

export type UserActionState = { error?: string; success?: string };

const userSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "El nombre es muy corto").max(150),
  email: z.string().trim().toLowerCase().email("Email inválido").max(255),
  role: z.enum(["admin", "user"]),
  active: z.boolean(),
  permissions: z.record(z.string(), z.unknown()),
  // Obligatoria al crear; al editar, vacía = no se cambia.
  password: z.string().max(200).optional(),
});

// Crear o editar un usuario. Salvaguardas: nadie se quita a sí mismo el rol de admin ni se
// desactiva (se quedaría fuera a mitad de la sesión), y siempre queda al menos un admin
// activo.
export async function saveUserAction(input: z.input<typeof userSchema>): Promise<UserActionState> {
  const authz = await authorizeAdmin();
  if (!authz.user) return { error: authz.error };

  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, name, email, role, active } = parsed.data;
  const password = parsed.data.password?.trim() ?? "";
  // Al admin no se le guardan permisos: los tiene todos.
  const permissions = role === "admin" ? {} : sanitizePermissions(parsed.data.permissions);

  if (!id && password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres" };
  if (id && password.length > 0 && password.length < 8) {
    return { error: "La nueva contraseña debe tener al menos 8 caracteres" };
  }

  const [emailTaken] = await db
    .select({ id: users.id })
    .from(users)
    .where(id ? and(eq(users.email, email), ne(users.id, id)) : eq(users.email, email));
  if (emailTaken) return { error: "Ya hay un usuario con ese email" };

  if (id) {
    const [current] = await db.select({ role: users.role, active: users.active }).from(users).where(eq(users.id, id));
    if (!current) return { error: "El usuario no existe" };

    const losesAdmin = current.role === "admin" && current.active && (role !== "admin" || !active);
    if (losesAdmin && id === authz.user.id) {
      return { error: "No puedes quitarte el rol de administrador ni desactivarte a ti mismo" };
    }
    if (losesAdmin) {
      const [{ admins }] = await db
        .select({ admins: count() })
        .from(users)
        .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, id)));
      if (admins === 0) return { error: "Tiene que quedar al menos un administrador activo" };
    }

    await db
      .update(users)
      .set({
        name,
        email,
        role,
        active,
        permissions,
        ...(password ? { passwordHash: await hashPassword(password) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));
  } else {
    await db.insert(users).values({ name, email, role, active, permissions, passwordHash: await hashPassword(password) });
  }

  revalidatePath("/usuarios");
  // Cambia el menú y la cabecera del usuario afectado (y de uno mismo si se renombra).
  revalidatePath("/", "layout");
  return { success: id ? "Usuario actualizado" : "Usuario creado" };
}
