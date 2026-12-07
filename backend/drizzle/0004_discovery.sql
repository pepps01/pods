CREATE TYPE "public"."featured_kind" AS ENUM('story', 'creator');--> statement-breakpoint
CREATE TABLE "collection_items" (
	"collection_id" uuid NOT NULL,
	"story_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "collection_items_collection_id_story_id_pk" PRIMARY KEY("collection_id","story_id")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "featured_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "featured_kind" NOT NULL,
	"ref_id" uuid NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "follows" (
	"follower_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_follower_id_creator_id_pk" PRIMARY KEY("follower_id","creator_id")
);
--> statement-breakpoint
CREATE TABLE "trending_scores" (
	"story_id" uuid PRIMARY KEY NOT NULL,
	"score" double precision NOT NULL,
	"computed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stories" ADD COLUMN "reads_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stories" ADD COLUMN "search" "tsvector";--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "featured_items" ADD CONSTRAINT "featured_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_users_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trending_scores" ADD CONSTRAINT "trending_scores_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_items_story_idx" ON "collection_items" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "featured_items_kind_idx" ON "featured_items" USING btree ("kind","starts_at");--> statement-breakpoint
CREATE INDEX "follows_creator_idx" ON "follows" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "stories_search_idx" ON "stories" USING gin ("search");--> statement-breakpoint
-- Search text for one story: title (A), tags and category (B), opening ~2,000 characters (C).
-- 'simple' keeps Nigerian names and Pidgin words intact instead of stemming them as English.
CREATE OR REPLACE FUNCTION pods_story_search(sid uuid) RETURNS tsvector LANGUAGE sql STABLE AS $$
  SELECT
    setweight(to_tsvector('simple', coalesce(s.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce((
      SELECT string_agg(t.name, ' ') FROM story_tags st JOIN tags t ON t.id = st.tag_id WHERE st.story_id = sid
    ), '') || ' ' || coalesce((
      SELECT string_agg(c.name, ' ') FROM story_categories sc JOIN categories c ON c.id = sc.category_id WHERE sc.story_id = sid
    ), '')), 'B') ||
    setweight(to_tsvector('simple', left(coalesce((
      SELECT string_agg(g.body, ' ' ORDER BY g.position) FROM story_segments g WHERE g.story_id = sid
    ), ''), 2000)), 'C')
  FROM stories s WHERE s.id = sid
$$;--> statement-breakpoint
UPDATE "stories" SET "search" = pods_story_search("id");--> statement-breakpoint
UPDATE "stories" s SET "reads_count" = (SELECT count(*) FROM "reading_history" r WHERE r.story_id = s.id);
