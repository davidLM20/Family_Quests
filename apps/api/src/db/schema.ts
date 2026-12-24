import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const households = pgTable("households", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const members = pgTable(
  "members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().unique(),
    displayName: text("display_name").notNull(),
    companionId: uuid("companion_id"),
    companionChangedAt: timestamp("companion_changed_at", {
      withTimezone: true,
    }),
    xp: integer("xp").default(0).notNull(),
    coins: integer("coins").default(0).notNull(),
  },
  (table) => [index("members_household_id_idx").on(table.householdId)],
);
