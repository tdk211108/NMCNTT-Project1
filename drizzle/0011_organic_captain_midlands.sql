CREATE TYPE "public"."voucher_kind" AS ENUM('order_percent', 'free_product');--> statement-breakpoint
CREATE TYPE "public"."voucher_source" AS ENUM('wheel', 'admin_gift');--> statement-breakpoint
CREATE TYPE "public"."wheel_outcome" AS ENUM('none', 'discount_5', 'discount_10', 'discount_15', 'hatsune_miku_5080');--> statement-breakpoint
CREATE TABLE "user_vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "voucher_kind" NOT NULL,
	"discount_percent" smallint NOT NULL,
	"target_product_id" text,
	"source" "voucher_source" NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"used_at" timestamp with time zone,
	"used_order_id" text,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_vouchers_code_unique" UNIQUE("code"),
	CONSTRAINT "user_vouchers_percent_chk" CHECK ("user_vouchers"."discount_percent" BETWEEN 1 AND 100),
	CONSTRAINT "user_vouchers_kind_target_chk" CHECK (("user_vouchers"."kind" = 'order_percent' AND "user_vouchers"."target_product_id" IS NULL) OR ("user_vouchers"."kind" = 'free_product' AND "user_vouchers"."target_product_id" IS NOT NULL AND "user_vouchers"."discount_percent" = 100)),
	CONSTRAINT "user_vouchers_title_len_chk" CHECK (char_length(btrim("user_vouchers"."title")) BETWEEN 2 AND 120)
);
--> statement-breakpoint
CREATE TABLE "wheel_spins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"outcome" "wheel_outcome" NOT NULL,
	"voucher_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_total_sum_chk";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "spin_credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_login_spins_granted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product_comments" ADD COLUMN "rating" numeric(2, 1);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "stock_quantity" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "voucher_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "voucher_code" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "voucher_title" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount_vnd" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_spins_granted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_vouchers" ADD CONSTRAINT "user_vouchers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_vouchers" ADD CONSTRAINT "user_vouchers_target_product_id_products_id_fk" FOREIGN KEY ("target_product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wheel_spins" ADD CONSTRAINT "wheel_spins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wheel_spins" ADD CONSTRAINT "wheel_spins_voucher_id_user_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."user_vouchers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_vouchers_user_created_idx" ON "user_vouchers" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_vouchers_user_unnotified_idx" ON "user_vouchers" USING btree ("user_id") WHERE "user_vouchers"."notified_at" IS NULL;--> statement-breakpoint
CREATE INDEX "wheel_spins_user_created_idx" ON "wheel_spins" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_voucher_id_user_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."user_vouchers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
DELETE FROM "public"."product_comments";--> statement-breakpoint
CREATE UNIQUE INDEX "product_comments_user_product_root_uq" ON "product_comments" USING btree ("product_id","user_id") WHERE "product_comments"."parent_id" IS NULL AND "product_comments"."is_admin" = false;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_spin_credits_nonneg_chk" CHECK ("users"."spin_credits" >= 0);--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_rating_range_chk" CHECK ("product_comments"."rating" IS NULL OR ("product_comments"."rating" >= 1 AND "product_comments"."rating" <= 5 AND ("product_comments"."rating" * 2) = floor("product_comments"."rating" * 2)));--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_role_structure_chk" CHECK (("product_comments"."is_admin" = false AND "product_comments"."parent_id" IS NULL AND "product_comments"."rating" IS NOT NULL) OR ("product_comments"."is_admin" = true AND "product_comments"."parent_id" IS NOT NULL AND "product_comments"."rating" IS NULL));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_nonneg_chk" CHECK ("products"."stock_quantity" >= 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_discount_range_chk" CHECK ("orders"."discount_vnd" >= 0 AND "orders"."discount_vnd" <= "orders"."subtotal_vnd" + "orders"."shipping_fee_vnd");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_total_sum_chk" CHECK ("orders"."total_vnd" = "orders"."subtotal_vnd" + "orders"."shipping_fee_vnd" - "orders"."discount_vnd");--> statement-breakpoint
UPDATE "public"."products" p
SET "stock_quantity" = 10
FROM "public"."gpu_variants" v
WHERE v."product_id" = p."id" AND v."is_limited_edition" = true;--> statement-breakpoint
DROP VIEW IF EXISTS "public"."storefront_products_v";--> statement-breakpoint
CREATE VIEW "public"."storefront_products_v" WITH (security_invoker = true) AS
WITH rows AS (
  SELECT p.id, p.category, p.name, p.price_vnd, p.image_url, p.updated_at, p.stock_quantity,
         c.vendor::text AS vendor, NULL::text AS aib_brand, NULL::text AS series_id,
         false AS is_limited_edition,
         c.socket, NULL::smallint AS vram_gb, c.passmark_raw
  FROM "public"."products" p
  JOIN "public"."cpu_specs" c ON c.product_id = p.id
  WHERE p.deleted_at IS NULL
  UNION ALL
  SELECT p.id, p.category, p.name, p.price_vnd, p.image_url, p.updated_at, p.stock_quantity,
         s.vendor::text AS vendor, v.aib_brand, s.id AS series_id,
         v.is_limited_edition,
         NULL::text AS socket, s.vram_gb, s.passmark_raw
  FROM "public"."products" p
  JOIN "public"."gpu_variants" v ON v.product_id = p.id
  JOIN "public"."gpu_series" s ON s.id = v.series_id
  WHERE p.deleted_at IS NULL AND s.deleted_at IS NULL
),
reviews AS (
  SELECT product_id,
         ROUND(AVG(rating)::numeric, 1) AS rating_avg,
         COUNT(*)::int AS rating_count
  FROM "public"."product_comments"
  WHERE parent_id IS NULL AND is_admin = false AND rating IS NOT NULL
  GROUP BY product_id
)
SELECT r.*,
       round(100.0 * r.passmark_raw / max(r.passmark_raw) OVER (PARTITION BY r.category), 1)
         AS normalized_score,
       lower(concat_ws(' ', r.name, r.vendor, r.aib_brand, r.socket, r.series_id)) AS search_text,
       rv.rating_avg,
       COALESCE(rv.rating_count, 0)::int AS rating_count
FROM rows r
LEFT JOIN reviews rv ON rv.product_id = r.id;--> statement-breakpoint
ALTER TABLE "public"."user_vouchers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."wheel_spins" ENABLE ROW LEVEL SECURITY;