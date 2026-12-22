CREATE TABLE "vault" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"password" jsonb NOT NULL,
	"recovery" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_single_check" CHECK ("vault"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "vault_items" (
	"page_id" uuid PRIMARY KEY NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_items_iv_check" CHECK (octet_length("vault_items"."iv") = 12),
	CONSTRAINT "vault_items_ciphertext_check" CHECK (octet_length("vault_items"."ciphertext") > 16 and octet_length("vault_items"."ciphertext") % 1024 = 16)
);
--> statement-breakpoint
ALTER TABLE "vault_items" ADD CONSTRAINT "vault_items_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_secret_empty_check" CHECK ("pages"."kind" <> 'secret' or ("pages"."title" = 'Защищённая запись' and "pages"."icon" is null and "pages"."cover" is null and "pages"."plain" = '' and "pages"."content" = '[]'::jsonb));