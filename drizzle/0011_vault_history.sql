CREATE TABLE "vault_history" (
	"version" integer PRIMARY KEY NOT NULL,
	"password" jsonb NOT NULL,
	"recovery" jsonb NOT NULL,
	"replaced_at" timestamp with time zone DEFAULT now() NOT NULL
);
