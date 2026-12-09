DROP INDEX "sensor_stock_zone_cell_unique";--> statement-breakpoint
ALTER TABLE "zones" ALTER COLUMN "rows" SET DEFAULT 4;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "has_top" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "furniture" varchar(120);--> statement-breakpoint
CREATE UNIQUE INDEX "sensor_stock_zone_row_sensor_unique" ON "sensor_stock" USING btree ("zone_id","row","sensor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sensor_stock_zone_row_accessory_unique" ON "sensor_stock" USING btree ("zone_id","row","accessory_id");--> statement-breakpoint
ALTER TABLE "sensor_stock" DROP COLUMN "col";--> statement-breakpoint
ALTER TABLE "zones" DROP COLUMN "cols";--> statement-breakpoint
-- Datos (escrito a mano): las tres estanterías blancas de la oficina pasan a ser un único
-- mueble de tres módulos, cada uno con su parte de arriba como hueco. En una base sin esas
-- zonas (dev) no toca nada.
UPDATE "zones" SET "has_top" = true, "furniture" = 'Estantería principal' WHERE "name" IN ('Estantería A', 'Estantería B', 'Estantería C');
