CREATE TYPE "public"."actor" AS ENUM('USER', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."application_state" AS ENUM('DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'INTERVIEWING', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'LAPSED');--> statement-breakpoint
CREATE TYPE "public"."experience_level" AS ENUM('student', 'graduate', 'junior', 'mid', 'senior');--> statement-breakpoint
CREATE TYPE "public"."opportunity_status" AS ENUM('ACTIVE', 'EXPIRED', 'CLOSED', 'REMOVED');--> statement-breakpoint
CREATE TYPE "public"."skill_proficiency" AS ENUM('aware', 'working', 'proficient', 'expert');--> statement-breakpoint
CREATE TYPE "public"."term_kind" AS ENUM('INCLUDE', 'EXCLUDE');--> statement-breakpoint
CREATE TYPE "public"."work_mode" AS ENUM('onsite', 'hybrid', 'remote');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "application" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "application_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"opportunity_id" bigint NOT NULL,
	"search_profile_id" bigint,
	"resume_version_id" bigint,
	"state" "application_state" DEFAULT 'DISCOVERED' NOT NULL,
	"priority" bigint,
	"notes" text,
	"external_ref" text,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "application_state_change" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "application_state_change_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"application_id" bigint NOT NULL,
	"from_state" "application_state",
	"to_state" "application_state" NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text,
	"actor" "actor" NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidate_profile" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "candidate_profile_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"display_name" text NOT NULL,
	"location_base" text,
	"willing_to_relocate" boolean DEFAULT false NOT NULL,
	"work_authorization" text,
	"experience_level" "experience_level" NOT NULL,
	"headline" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidate_skill" (
	"candidate_profile_id" bigint NOT NULL,
	"skill_id" bigint NOT NULL,
	"proficiency" "skill_proficiency" NOT NULL,
	"years_experience" numeric,
	"evidence" text,
	CONSTRAINT "candidate_skill_candidate_profile_id_skill_id_pk" PRIMARY KEY("candidate_profile_id","skill_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opportunity_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"title" text NOT NULL,
	"company_name" text NOT NULL,
	"location_raw" text,
	"location_normalized" text,
	"work_mode" "work_mode",
	"salary_min" numeric,
	"salary_max" numeric,
	"salary_currency" text,
	"salary_raw" text,
	"experience_level" "experience_level",
	"description_text" text,
	"posting_url" text,
	"source" text NOT NULL,
	"source_job_id" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"posted_date" date,
	"closing_date" date,
	"status" "opportunity_status" DEFAULT 'ACTIVE' NOT NULL,
	"canonical_opportunity_id" bigint,
	"raw_payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunity_salary_range" CHECK ("opportunity"."salary_max" IS NULL OR "opportunity"."salary_min" IS NULL OR "opportunity"."salary_max" >= "opportunity"."salary_min")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity_match" (
	"opportunity_id" bigint NOT NULL,
	"search_profile_id" bigint NOT NULL,
	"score" numeric NOT NULL,
	"score_breakdown" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunity_match_opportunity_id_search_profile_id_pk" PRIMARY KEY("opportunity_id","search_profile_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity_snapshot" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opportunity_snapshot_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"opportunity_id" bigint NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_fields" text[] NOT NULL,
	"raw_payload" jsonb
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_type" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "role_type_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_profile" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_profile_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"description" text,
	"experience_level_target" "experience_level",
	"work_modes" "work_mode"[] DEFAULT '{}' NOT NULL,
	"salary_floor" numeric,
	"salary_currency" text DEFAULT 'AUD' NOT NULL,
	"weight_keywords" numeric DEFAULT '1.0' NOT NULL,
	"weight_location" numeric DEFAULT '1.0' NOT NULL,
	"weight_salary" numeric DEFAULT '1.0' NOT NULL,
	"weight_experience" numeric DEFAULT '1.0' NOT NULL,
	"weight_recency" numeric DEFAULT '1.0' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_profile_region" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_profile_region_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"search_profile_id" bigint NOT NULL,
	"region" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_profile_role_type" (
	"search_profile_id" bigint NOT NULL,
	"role_type_id" bigint NOT NULL,
	CONSTRAINT "search_profile_role_type_search_profile_id_role_type_id_pk" PRIMARY KEY("search_profile_id","role_type_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_profile_term" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_profile_term_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"search_profile_id" bigint NOT NULL,
	"kind" "term_kind" NOT NULL,
	"term" text NOT NULL,
	"weight" numeric DEFAULT '1.0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "skill" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "skill_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"category" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "application" ADD CONSTRAINT "application_opportunity_id_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "application" ADD CONSTRAINT "application_search_profile_id_search_profile_id_fk" FOREIGN KEY ("search_profile_id") REFERENCES "public"."search_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "application_state_change" ADD CONSTRAINT "application_state_change_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidate_skill" ADD CONSTRAINT "candidate_skill_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidate_skill" ADD CONSTRAINT "candidate_skill_skill_id_skill_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skill"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "opportunity_match" ADD CONSTRAINT "opportunity_match_opportunity_id_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "opportunity_match" ADD CONSTRAINT "opportunity_match_search_profile_id_search_profile_id_fk" FOREIGN KEY ("search_profile_id") REFERENCES "public"."search_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "opportunity_snapshot" ADD CONSTRAINT "opportunity_snapshot_opportunity_id_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "search_profile_region" ADD CONSTRAINT "search_profile_region_search_profile_id_search_profile_id_fk" FOREIGN KEY ("search_profile_id") REFERENCES "public"."search_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "search_profile_role_type" ADD CONSTRAINT "search_profile_role_type_search_profile_id_search_profile_id_fk" FOREIGN KEY ("search_profile_id") REFERENCES "public"."search_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "search_profile_role_type" ADD CONSTRAINT "search_profile_role_type_role_type_id_role_type_id_fk" FOREIGN KEY ("role_type_id") REFERENCES "public"."role_type"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "search_profile_term" ADD CONSTRAINT "search_profile_term_search_profile_id_search_profile_id_fk" FOREIGN KEY ("search_profile_id") REFERENCES "public"."search_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "application_one_open_per_opportunity" ON "application" USING btree ("opportunity_id") WHERE "application"."state" NOT IN ('ACCEPTED','REJECTED','WITHDRAWN','LAPSED');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "application_state_idx" ON "application" USING btree ("state");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "opportunity_source_job_uq" ON "opportunity" USING btree ("source","source_job_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_type_name_uq" ON "role_type" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "search_profile_name_uq" ON "search_profile" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "search_profile_one_active" ON "search_profile" USING btree ("is_active") WHERE "search_profile"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "skill_name_uq" ON "skill" USING btree ("name");