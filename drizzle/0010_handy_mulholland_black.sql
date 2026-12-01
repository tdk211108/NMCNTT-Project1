ALTER TABLE "product_comments" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_comments" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_comments" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_parent_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."product_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_comments_parent_idx" ON "product_comments" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_author_chk" CHECK (("product_comments"."is_admin" = true AND "product_comments"."user_id" IS NULL) OR ("product_comments"."is_admin" = false AND "product_comments"."user_id" IS NOT NULL));