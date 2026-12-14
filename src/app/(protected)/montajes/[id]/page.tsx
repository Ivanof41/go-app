import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canAccessMontaje, requirePage } from "@/lib/authz";
import { can, isAdmin } from "@/lib/permissions";
import { getAssigneesByMontaje, getMontajeById, listMontajeItems } from "@/lib/montajes/queries";
import { listAssignableUsers } from "@/lib/users/queries";
import { getStockQuantityByItem, listAccessories, listSensors } from "@/lib/inventario/queries";
import { getInstallLinkBaseUrl } from "@/lib/montajes/base-url";
import { MontajeHeader } from "@/components/montajes/MontajeHeader";
import { MontajeDetail } from "@/components/montajes/MontajeDetail";
import { MontajeTabs } from "@/components/montajes/MontajeTabs";

export default async function MontajeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const user = await requirePage("montajes");

  const { id } = await params;
  const { edit } = await searchParams;
  // Un instalador solo puede abrir los montajes que tiene asignados.
  if (!(await canAccessMontaje(user, id))) redirect("/montajes");
  const admin = isAdmin(user);
  const canEdit = can(user, "montajes", "edit");
  const montaje = await getMontajeById(id);
  if (!montaje) redirect("/montajes");

  const [items, sensorRows, accessoryRows, installLinkBaseUrl, stockById, assigneesById, assignableUsers] = await Promise.all([
    listMontajeItems(id),
    listSensors(),
    listAccessories(),
    getInstallLinkBaseUrl(),
    getStockQuantityByItem(),
    getAssigneesByMontaje([id]),
    admin ? listAssignableUsers() : [],
  ]);
  const sensorOptions = sensorRows.map((s) => ({ ...s, stock: stockById.get(s.id) ?? 0 }));
  const accessoryOptions = accessoryRows.map((a) => ({ ...a, stock: stockById.get(a.id) ?? 0 }));

  return (
    <div className="px-6 py-10">
      <Link
        href="/montajes"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-c24-text-muted transition hover:text-c24-navy"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} /> Volver a Montajes
      </Link>

      <div className="mt-4">
        <MontajeTabs montajeId={montaje.id} active="gestion" />
      </div>

      <div className="mt-4 flex flex-col gap-6">
        <MontajeHeader
          montaje={montaje}
          startedAt={montaje.startedAt}
          installToken={montaje.installToken}
          installLinkBaseUrl={installLinkBaseUrl}
          initialEditing={edit === "1"}
          canEdit={canEdit}
          isAdmin={admin}
          assignees={assigneesById.get(id) ?? []}
          assignableUsers={assignableUsers}
        />

        <MontajeDetail
          montajeId={montaje.id}
          startedAt={montaje.startedAt}
          items={items}
          sensorOptions={sensorOptions}
          accessoryOptions={accessoryOptions}
          canEdit={canEdit}
        />
      </div>
    </div>
  );
}
