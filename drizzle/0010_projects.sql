CREATE TYPE "public"."project_status" AS ENUM('idea', 'active', 'paused', 'done');--> statement-breakpoint
CREATE TYPE "public"."stage_status" AS ENUM('todo', 'doing', 'done');--> statement-breakpoint
CREATE TABLE "project_commits" (
	"project_id" uuid NOT NULL,
	"sha" text NOT NULL,
	"author" text NOT NULL,
	"login" text,
	"message" text NOT NULL,
	"committed_at" timestamp with time zone NOT NULL,
	"additions" integer,
	"deletions" integer,
	"url" text NOT NULL,
	CONSTRAINT "project_commits_project_id_sha_pk" PRIMARY KEY("project_id","sha")
);
--> statement-breakpoint
CREATE TABLE "project_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" "stage_status" DEFAULT 'todo' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "project_sync" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"etag" text,
	"error" text,
	"default_branch" text,
	"open_issues" integer,
	"open_pulls" integer
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "project_status" DEFAULT 'idea' NOT NULL,
	"repo" text,
	"color" text DEFAULT 'gray' NOT NULL,
	"started_at" date,
	"due_at" date,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_commits" ADD CONSTRAINT "project_commits_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sync" ADD CONSTRAINT "project_sync_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_commits_date_idx" ON "project_commits" USING btree ("project_id","committed_at");--> statement-breakpoint
CREATE INDEX "project_stages_project_idx" ON "project_stages" USING btree ("project_id","position");