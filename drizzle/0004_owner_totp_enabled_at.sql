ALTER TABLE "auth_guard" ADD COLUMN "two_factor_enabled_at" timestamp;--> statement-breakpoint
-- Тем, у кого TOTP уже включён, момент включения = время миграции (UTC, как session.created_at):
-- все сессии, выданные раньше, перестают открывать кабинет, нужен новый вход с кодом.
INSERT INTO "auth_guard" ("user_id", "two_factor_enabled_at")
SELECT "id", now() AT TIME ZONE 'UTC' FROM "user" WHERE "two_factor_enabled" = true
ON CONFLICT ("user_id") DO UPDATE SET "two_factor_enabled_at" = excluded."two_factor_enabled_at", "updated_at" = now();
