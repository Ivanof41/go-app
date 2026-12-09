import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Default de Server Actions es 1MB — insuficiente para fotos de Montajes (tope propio
  // de la app: 10MB) y manuales PDF de Sensor (tope propio: 20MB). 25MB deja margen para
  // que el mensaje de error en español de la app salte antes que el límite de Next.
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  // "Gestionar zonas" se quitó (el mueble es fijo): quien la tenga en marcadores o en el
  // historial vuelve a Stock en vez de ver un 404.
  redirects() {
    return [{ source: "/inventario/zonas/gestionar", destination: "/inventario/zonas?tab=zonas", permanent: false }];
  },
};

export default nextConfig;
