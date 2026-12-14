CREATE TABLE "montaje_assignees" (
	"montaje_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "montaje_assignees_montaje_id_user_id_pk" PRIMARY KEY("montaje_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permissions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "montaje_assignees" ADD CONSTRAINT "montaje_assignees_montaje_id_montajes_id_fk" FOREIGN KEY ("montaje_id") REFERENCES "public"."montajes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "montaje_assignees" ADD CONSTRAINT "montaje_assignees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;