CREATE TABLE "product_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_comments_rating_chk" CHECK ("product_comments"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "product_comments_content_len_chk" CHECK (char_length(btrim("product_comments"."content")) BETWEEN 2 AND 1000)
);
--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_comments" ADD CONSTRAINT "product_comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_comments_product_created_idx" ON "product_comments" USING btree ("product_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "product_comments_user_idx" ON "product_comments" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "public"."product_comments" ENABLE ROW LEVEL SECURITY;