import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Payload expects an index on the parent of every translated table (11 of them) and no
// migration created them. They only make reads faster. `IF NOT EXISTS` is added by hand, as
// ADR-0011 asks: the statements only add, and can run twice.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE INDEX IF NOT EXISTS "songs_locales_parent_id_idx" ON "songs_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "media_locales_parent_id_idx" ON "media_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "home_skills_entries_locales_parent_id_idx" ON "home_skills_entries_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "home_timeline_entries_locales_parent_id_idx" ON "home_timeline_entries_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "home_locales_parent_id_idx" ON "home_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "contact_brief_points_locales_parent_id_idx" ON "contact_brief_points_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "contact_practical_entries_locales_parent_id_idx" ON "contact_practical_entries_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "contact_locales_parent_id_idx" ON "contact_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "legals_locales_parent_id_idx" ON "legals_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "settings_social_links_locales_parent_id_idx" ON "settings_social_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "settings_locales_parent_id_idx" ON "settings_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "songs_locales_parent_id_idx";
  DROP INDEX IF EXISTS "media_locales_parent_id_idx";
  DROP INDEX IF EXISTS "home_skills_entries_locales_parent_id_idx";
  DROP INDEX IF EXISTS "home_timeline_entries_locales_parent_id_idx";
  DROP INDEX IF EXISTS "home_locales_parent_id_idx";
  DROP INDEX IF EXISTS "contact_brief_points_locales_parent_id_idx";
  DROP INDEX IF EXISTS "contact_practical_entries_locales_parent_id_idx";
  DROP INDEX IF EXISTS "contact_locales_parent_id_idx";
  DROP INDEX IF EXISTS "legals_locales_parent_id_idx";
  DROP INDEX IF EXISTS "settings_social_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "settings_locales_parent_id_idx";`)
}
