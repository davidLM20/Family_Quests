import {
  index,
  integer,
  pgTable,
  real,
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

export const companions = pgTable("companions", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  affinityCategory: text("affinity_category").notNull(),
  bonusRate: real("bonus_rate").default(0.2).notNull(),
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
    companionId: uuid("companion_id").references(() => companions.id, {
      onDelete: "set null",
    }),
    companionChangedAt: timestamp("companion_changed_at", {
      withTimezone: true,
    }),
    xp: integer("xp").default(0).notNull(),
    coins: integer("coins").default(0).notNull(),
  },
  (table) => [index("members_household_id_idx").on(table.householdId)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category").notNull(),
    type: text("type").default("simple").notNull(),
    basePoints: integer("base_points").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("tasks_household_id_status_idx").on(table.householdId, table.status),
  ],
);

export const taskItems = pgTable(
  "task_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    completedBy: uuid("completed_by").references(() => members.id, {
      onDelete: "set null",
    }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // Guardia interna antifarming: evita acreditar puntos duplicados al desmarcar/remarcar un ítem.
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("task_items_task_id_idx").on(table.taskId)],
);

export const taskLogs = pgTable(
  "task_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    pointsEarned: integer("points_earned").notNull(),
    coinsEarned: integer("coins_earned").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("task_logs_task_id_idx").on(table.taskId),
    index("task_logs_member_id_completed_at_idx").on(
      table.memberId,
      table.completedAt,
    ),
  ],
);
