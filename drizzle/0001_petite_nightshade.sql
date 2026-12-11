CREATE TABLE "canteen_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"menu_item_id" integer,
	"item_name_snapshot" varchar(100) NOT NULL,
	"unit_price" integer NOT NULL,
	"quantity" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canteen_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"roll_number" varchar(50) NOT NULL,
	"name_snapshot" varchar(255) NOT NULL,
	"block_room_snapshot" varchar(20) NOT NULL,
	"phone" varchar(10) NOT NULL,
	"delivery_note" varchar(200),
	"status" varchar(20) DEFAULT 'placed' NOT NULL,
	"total_amount" integer NOT NULL,
	"reject_reason" text,
	"placed_at" timestamp DEFAULT now() NOT NULL,
	"accepted_at" timestamp,
	"delivered_at" timestamp,
	"rejected_at" timestamp,
	"cancelled_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canteen_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"is_open" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(100)
);
--> statement-breakpoint
CREATE TABLE "canteen_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" varchar(50) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "canteen_users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"category" varchar(50) NOT NULL,
	"price" integer NOT NULL,
	"in_stock" boolean DEFAULT true NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "phone" varchar(10);--> statement-breakpoint
ALTER TABLE "canteen_order_items" ADD CONSTRAINT "canteen_order_items_order_id_canteen_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."canteen_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canteen_order_items" ADD CONSTRAINT "canteen_order_items_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canteen_orders" ADD CONSTRAINT "canteen_orders_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "canteen_orders_status_placed_at_idx" ON "canteen_orders" USING btree ("status","placed_at");--> statement-breakpoint
CREATE INDEX "canteen_orders_student_id_idx" ON "canteen_orders" USING btree ("student_id");