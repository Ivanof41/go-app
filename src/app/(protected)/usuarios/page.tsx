import { requireAdminPage } from "@/lib/authz";
import { listUsers } from "@/lib/users/queries";
import { UsersManager } from "@/components/usuarios/UsersManager";

export default async function UsuariosPage() {
  const me = await requireAdminPage();
  const users = await listUsers();

  return (
    <div className="px-6 py-10">
      <UsersManager users={users} currentUserId={me.id} />
    </div>
  );
}
