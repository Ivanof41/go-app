import {
  Antenna,
  BatteryCharging,
  BatteryFull,
  Bluetooth,
  Box,
  Cable,
  Camera,
  CreditCard,
  Droplets,
  Gauge,
  HelpCircle,
  Package,
  Router,
  Satellite,
  Sun,
  Thermometer,
  Waves,
  Wifi,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

// Lista abierta a propósito (ver el comentario en sensors.type de src/db/schema.ts):
// se espera seguir agregando íconos (tipos de sensor y accesorios que llevan) sin
// que eso implique una migración de base de datos.
export const SENSOR_TYPES = [
  { value: "presion", label: "Presión", icon: Gauge },
  { value: "electricidad", label: "Electricidad", icon: Zap },
  { value: "consumo_agua", label: "Consumo de agua", icon: Droplets },
  { value: "temperatura", label: "Temperatura", icon: Thermometer },
  { value: "pasarela_lorawan", label: "Pasarela LoRaWAN", icon: Antenna },
  { value: "nivel_agua", label: "Nivel de agua", icon: Waves },
  { value: "calidad_aire", label: "Calidad del aire", icon: Wind },
  { value: "bateria", label: "Batería", icon: BatteryFull },
  { value: "cargador", label: "Cargador", icon: BatteryCharging },
  { value: "panel_solar", label: "Panel solar", icon: Sun },
  { value: "router", label: "Router / gateway", icon: Router },
  { value: "satelite", label: "Satélite / GPS", icon: Satellite },
  { value: "camara", label: "Cámara", icon: Camera },
  { value: "soporte", label: "Soporte / kit de montaje", icon: Package },
  { value: "carcasa", label: "Carcasa", icon: Box },
  { value: "cable", label: "Cable / conector", icon: Cable },
  { value: "tarjeta_sim", label: "Tarjeta SIM", icon: CreditCard },
  { value: "wifi", label: "WiFi", icon: Wifi },
  { value: "bluetooth", label: "Bluetooth", icon: Bluetooth },
  { value: "otro", label: "Otro", icon: HelpCircle },
] as const;

export type SensorTypeValue = (typeof SENSOR_TYPES)[number]["value"];

export const SENSOR_TYPE_VALUES = SENSOR_TYPES.map((t) => t.value) as [SensorTypeValue, ...SensorTypeValue[]];

export function getSensorTypeIcon(type: string): LucideIcon {
  return SENSOR_TYPES.find((t) => t.value === type)?.icon ?? HelpCircle;
}

export function getSensorTypeLabel(type: string): string {
  return SENSOR_TYPES.find((t) => t.value === type)?.label ?? "Otro";
}

// Color de las cajas de la maqueta de Stock según la categoría (tipo) del sensor o
// accesorio. Los 20 tipos se agrupan en 8 familias para que los colores se distingan de
// un vistazo; las clases van completas (no armadas con plantillas) para que Tailwind
// las encuentre al compilar.
export const SENSOR_TYPE_FAMILIES = [
  { key: "electricidad", label: "Electricidad", types: ["electricidad"], box: "border-amber-300 bg-amber-100 text-amber-900", dot: "bg-amber-400" },
  { key: "agua", label: "Agua y presión", types: ["consumo_agua", "nivel_agua", "presion"], box: "border-sky-300 bg-sky-100 text-sky-900", dot: "bg-sky-400" },
  { key: "temperatura", label: "Temperatura", types: ["temperatura"], box: "border-rose-300 bg-rose-100 text-rose-900", dot: "bg-rose-400" },
  { key: "aire", label: "Calidad del aire", types: ["calidad_aire"], box: "border-emerald-300 bg-emerald-100 text-emerald-900", dot: "bg-emerald-400" },
  { key: "conectividad", label: "Conectividad", types: ["pasarela_lorawan", "router", "satelite", "wifi", "bluetooth", "tarjeta_sim"], box: "border-violet-300 bg-violet-100 text-violet-900", dot: "bg-violet-400" },
  { key: "energia", label: "Energía", types: ["bateria", "cargador", "panel_solar"], box: "border-lime-300 bg-lime-100 text-lime-900", dot: "bg-lime-500" },
  { key: "montaje", label: "Montaje y cableado", types: ["soporte", "carcasa", "cable", "camara"], box: "border-stone-300 bg-stone-100 text-stone-800", dot: "bg-stone-400" },
  { key: "otro", label: "Otros", types: ["otro"], box: "border-slate-300 bg-slate-100 text-slate-800", dot: "bg-slate-400" },
] as const;

export type SensorTypeFamily = (typeof SENSOR_TYPE_FAMILIES)[number];

export function getSensorTypeFamily(type: string): SensorTypeFamily {
  return (
    SENSOR_TYPE_FAMILIES.find((f) => (f.types as readonly string[]).includes(type)) ??
    SENSOR_TYPE_FAMILIES[SENSOR_TYPE_FAMILIES.length - 1]
  );
}
