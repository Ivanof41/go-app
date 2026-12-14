DROP INDEX "sensor_stock_zone_row_sensor_unique";--> statement-breakpoint
DROP INDEX "sensor_stock_zone_row_accessory_unique";--> statement-breakpoint
ALTER TABLE "sensor_stock" ADD COLUMN "slot" varchar(16) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "shelf_slots" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "sensor_stock_zone_slot_sensor_unique" ON "sensor_stock" USING btree ("zone_id","row","slot","sensor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sensor_stock_zone_slot_accessory_unique" ON "sensor_stock" USING btree ("zone_id","row","slot","accessory_id");