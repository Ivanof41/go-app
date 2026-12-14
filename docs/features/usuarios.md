# Usuarios, roles y permisos

## Qué se construyó (migración 0020)

- **Dos roles** (`users.role`, el enum `admin`/`user` ya existía pero no se usaba):
  - **Admin**: acceso a todo, incluida la página **Usuarios** (`/usuarios`). Sus `permissions` se ignoran.
  - **Usuario** (instalador): solo lo que el admin le active por sección.
- **Permisos por sección** en `users.permissions` (jsonb, `{ stock: "view", montajes: "edit" }`). Secciones: Dashboard (solo Ver), Dispositivos, Stock y Montajes (Ver / Editar). Todo vive en `lib/permissions.ts` (`SECTIONS`, `can`, `levelFor`, `homePath`). Sin dependencias de servidor, así lo usan tanto el servidor como el menú.
- **Montajes asignados**: tabla `montaje_assignees` (varios instaladores por montaje). Un usuario solo ve y toca los montajes en los que figura; el admin los asigna desde la ficha del montaje ("Asignar"/"Cambiar"). Crear, borrar, asignar y el enlace público del técnico son solo de admin. Con "Editar", el instalador puede cambiar los datos, añadir dispositivos, iniciar el montaje y hacer el checklist de sus montajes.
- **Desactivar en vez de borrar** (`users.active`): conserva el historial. Un usuario inactivo no puede entrar (`authorize` de NextAuth) y su sesión abierta deja de valer en la siguiente petición porque `getCurrentUser()` lee el usuario de la base en cada petición, no del token.
- **El enlace público `/i/[token]`** sigue igual: sirve para técnicos sin cuenta.

## Dónde se comprueba (lib/authz.ts)

Ocultar botones es solo comodidad. Lo que protege de verdad:

- **Páginas**: `requirePage(section, level)` / `requireAdminPage()`. Sin permiso, la página redirige a la primera sección permitida (`homePath`), o a `/ajustes` si no tiene ninguna. Las páginas de un montaje concreto (Gestión, Instalación, PDF) además llaman a `canAccessMontaje`.
- **Server Actions**: `authorize(section)` (por defecto exige "edit"), `authorizeAdmin()`, y en montajes `montajeDenied` / `montajeItemDenied` después de validar el id.
- **Rutas de la API**: fotos de ítems (permiso de Montajes + asignación, o el token público), manuales (Dispositivos o Montajes, o el token), plantilla Excel (Dispositivos · Editar), geocode (Montajes · Editar).

## Salvaguardas

- Nadie puede quitarse a sí mismo el rol de admin ni desactivarse.
- Siempre tiene que quedar al menos un admin activo.
- Al guardar, los permisos se limpian con `sanitizePermissions` (solo secciones y niveles conocidos).

## Pendiente / a decidir

- Los instaladores con acceso a Montajes o Stock ven costes, precios de venta y beneficio. Si no deben verlos, habría que ocultarlos para el rol Usuario.
