import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_COMPANIONS } from "@family-quests/shared";
import { sql } from "drizzle-orm";
import { type Database, getDb } from "./index.js";
import { companions } from "./schema.js";

export type SeedDatabase = Pick<Database, "insert">;

export async function seedBaseCompanions(db: SeedDatabase): Promise<void> {
  await db
    .insert(companions)
    .values(
      BASE_COMPANIONS.map((companion) => ({
        slug: companion.slug,
        name: companion.name,
        affinityCategory: companion.affinityCategory,
        bonusRate: companion.bonusRate,
      })),
    )
    .onConflictDoUpdate({
      target: companions.slug,
      set: {
        name: sql`excluded.name`,
        affinityCategory: sql`excluded.affinity_category`,
        bonusRate: sql`excluded.bonus_rate`,
      },
    });
}

const isMainModule =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMainModule) {
  const db = getDb();
  await seedBaseCompanions(db);
  process.exit(0);
}
