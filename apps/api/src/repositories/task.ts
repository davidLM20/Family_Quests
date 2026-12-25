import { randomUUID } from "node:crypto";
import {
  type CompanionSummary,
  type CompleteTaskResponse,
  calculateTaskPoints,
  companionSummarySchema,
  type ListTasksQuery,
  type Member,
  pointsToXp,
  type Task,
  type TaskCategory,
  type TaskLog,
  type TaskType,
  taskCategorySchema,
  taskStatusSchema,
  taskTypeSchema,
  type UpdateTaskInput,
} from "@family-quests/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { companions, members, taskLogs, tasks } from "../db/schema.js";

export class HouseholdMembershipRequiredError extends Error {
  constructor() {
    super("User must belong to a household");
    this.name = "HouseholdMembershipRequiredError";
  }
}

export class TaskNotFoundError extends Error {
  constructor() {
    super("Task not found");
    this.name = "TaskNotFoundError";
  }
}

export class TaskNotCompletableError extends Error {
  constructor(message = "Task cannot be completed directly") {
    super(message);
    this.name = "TaskNotCompletableError";
  }
}

export interface CreateTaskRepoInput {
  title: string;
  category: TaskCategory;
  basePoints: number;
  type: TaskType;
}

export interface TaskRepository {
  listByUserId(userId: string, query: ListTasksQuery): Promise<Task[]>;
  createForUser(userId: string, input: CreateTaskRepoInput): Promise<Task>;
  updateForUser(
    userId: string,
    taskId: string,
    input: UpdateTaskInput,
  ): Promise<Task>;
  archiveForUser(userId: string, taskId: string): Promise<Task>;
  completeForUser(
    userId: string,
    taskId: string,
  ): Promise<CompleteTaskResponse>;
}

export interface CompanionRecord {
  id: string;
  slug: string;
  name: string;
  affinityCategory: string;
  bonusRate: number;
}

export interface InMemoryTaskRepository extends TaskRepository {
  seedMember(member: Member): void;
  seedCompanion(companion: CompanionRecord): void;
}

function mapTask(row: typeof tasks.$inferSelect): Task {
  return {
    id: row.id,
    householdId: row.householdId,
    title: row.title,
    category: taskCategorySchema.parse(row.category),
    type: taskTypeSchema.parse(row.type),
    basePoints: row.basePoints,
    status: taskStatusSchema.parse(row.status),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapTaskLog(row: typeof taskLogs.$inferSelect): TaskLog {
  return {
    id: row.id,
    taskId: row.taskId,
    memberId: row.memberId,
    pointsEarned: row.pointsEarned,
    coinsEarned: row.coinsEarned,
    completedAt: row.completedAt.toISOString(),
  };
}

function mapCompanionSummary(
  row: CompanionRecord | null | undefined,
): CompanionSummary | null {
  if (!row) {
    return null;
  }
  const parsed = companionSummarySchema.safeParse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    affinityCategory: row.affinityCategory,
    bonusRate: row.bonusRate,
  });
  return parsed.success ? parsed.data : null;
}

function mapMember(
  row: typeof members.$inferSelect,
  companion: CompanionSummary | null = null,
): Member {
  return {
    id: row.id,
    householdId: row.householdId,
    userId: row.userId,
    displayName: row.displayName,
    companionId: row.companionId,
    companionChangedAt: row.companionChangedAt
      ? row.companionChangedAt.toISOString()
      : null,
    xp: row.xp,
    coins: row.coins,
    companion,
  };
}

export function createDrizzleTaskRepository(
  getDbInstance: () => Database,
): TaskRepository {
  const getMemberOrThrow = async (db: Database, userId: string) => {
    const [member] = await db
      .select()
      .from(members)
      .where(eq(members.userId, userId))
      .limit(1);

    if (!member) {
      throw new HouseholdMembershipRequiredError();
    }

    return member;
  };

  return {
    async listByUserId(userId, query) {
      const db = getDbInstance();
      const member = await getMemberOrThrow(db, userId);

      const conditions = [
        eq(tasks.householdId, member.householdId),
        eq(tasks.status, query.status),
      ];
      if (query.category) {
        conditions.push(eq(tasks.category, query.category));
      }

      const rows = await db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.createdAt));

      return rows.map(mapTask);
    },

    async createForUser(userId, input) {
      const db = getDbInstance();
      const member = await getMemberOrThrow(db, userId);

      const [created] = await db
        .insert(tasks)
        .values({
          householdId: member.householdId,
          title: input.title,
          category: input.category,
          type: input.type,
          basePoints: input.basePoints,
          status: "active",
        })
        .returning();

      if (!created) {
        throw new Error("Failed to create task");
      }

      return mapTask(created);
    },

    async updateForUser(userId, taskId, input) {
      const db = getDbInstance();
      const member = await getMemberOrThrow(db, userId);

      const updates: Partial<typeof tasks.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (input.title !== undefined) {
        updates.title = input.title;
      }
      if (input.category !== undefined) {
        updates.category = input.category;
      }
      if (input.basePoints !== undefined) {
        updates.basePoints = input.basePoints;
      }
      if (input.type !== undefined) {
        updates.type = input.type;
      }
      if (input.status !== undefined) {
        updates.status = input.status;
      }

      const [updated] = await db
        .update(tasks)
        .set(updates)
        .where(
          and(eq(tasks.id, taskId), eq(tasks.householdId, member.householdId)),
        )
        .returning();

      if (!updated) {
        throw new TaskNotFoundError();
      }

      return mapTask(updated);
    },

    async archiveForUser(userId, taskId) {
      const db = getDbInstance();
      const member = await getMemberOrThrow(db, userId);

      const [archived] = await db
        .update(tasks)
        .set({
          status: "archived",
          updatedAt: new Date(),
        })
        .where(
          and(eq(tasks.id, taskId), eq(tasks.householdId, member.householdId)),
        )
        .returning();

      if (!archived) {
        throw new TaskNotFoundError();
      }

      return mapTask(archived);
    },

    async completeForUser(userId, taskId) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        const [member] = await tx
          .select()
          .from(members)
          .where(eq(members.userId, userId))
          .limit(1);

        if (!member) {
          throw new HouseholdMembershipRequiredError();
        }

        // FOR SHARE evita que un PATCH/DELETE concurrente archive o cambie a compound entre el SELECT y el INSERT.
        const [taskRow] = await tx
          .select()
          .from(tasks)
          .where(
            and(
              eq(tasks.id, taskId),
              eq(tasks.householdId, member.householdId),
            ),
          )
          .limit(1)
          .for("share");

        if (!taskRow) {
          throw new TaskNotFoundError();
        }

        const task = mapTask(taskRow);
        if (task.status !== "active") {
          throw new TaskNotCompletableError(
            "Only active tasks can be completed",
          );
        }
        if (task.type === "compound") {
          throw new TaskNotCompletableError(
            "Compound tasks must be completed via their checklist items",
          );
        }

        let companionSummary: CompanionSummary | null = null;
        if (member.companionId) {
          const [companion] = await tx
            .select()
            .from(companions)
            .where(eq(companions.id, member.companionId))
            .limit(1);

          if (companion) {
            companionSummary = mapCompanionSummary(companion);
          }
        }

        const points = calculateTaskPoints({
          basePoints: task.basePoints,
          taskCategory: task.category,
          companionAffinity: companionSummary?.affinityCategory ?? null,
          bonusRate: companionSummary?.bonusRate,
        });
        const xpEarned = pointsToXp(points.pointsEarned);

        const [createdLog] = await tx
          .insert(taskLogs)
          .values({
            taskId: task.id,
            memberId: member.id,
            pointsEarned: points.pointsEarned,
            coinsEarned: points.coinsEarned,
          })
          .returning();

        if (!createdLog) {
          throw new Error("Failed to create task log");
        }

        const [updatedMember] = await tx
          .update(members)
          .set({
            xp: sql`${members.xp} + ${xpEarned}`,
            coins: sql`${members.coins} + ${points.coinsEarned}`,
          })
          .where(eq(members.id, member.id))
          .returning();

        if (!updatedMember) {
          throw new Error("Failed to update member balance");
        }

        return {
          task,
          taskLog: mapTaskLog(createdLog),
          points,
          member: mapMember(updatedMember, companionSummary),
        };
      });
    },
  };
}

export function createInMemoryTaskRepository(): InMemoryTaskRepository {
  const memberByUserId = new Map<string, Member>();
  const companionStore = new Map<string, CompanionRecord>();
  const taskStore = new Map<string, Task>();
  const taskLogList: TaskLog[] = [];

  const getMemberOrThrow = (userId: string): Member => {
    const member = memberByUserId.get(userId);
    if (!member) {
      throw new HouseholdMembershipRequiredError();
    }
    return member;
  };

  return {
    seedMember(member) {
      memberByUserId.set(member.userId, { ...member });
    },

    seedCompanion(companion) {
      companionStore.set(companion.id, { ...companion });
    },

    async listByUserId(userId, query) {
      const member = getMemberOrThrow(userId);
      return Array.from(taskStore.values())
        .filter((task) => {
          if (task.householdId !== member.householdId) {
            return false;
          }
          if (task.status !== query.status) {
            return false;
          }
          if (query.category && task.category !== query.category) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async createForUser(userId, input) {
      const member = getMemberOrThrow(userId);
      const now = new Date().toISOString();
      const task: Task = {
        id: randomUUID(),
        householdId: member.householdId,
        title: input.title,
        category: input.category,
        type: input.type,
        basePoints: input.basePoints,
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
      taskStore.set(task.id, task);
      return { ...task };
    },

    async updateForUser(userId, taskId, input) {
      const member = getMemberOrThrow(userId);
      const existing = taskStore.get(taskId);
      if (!existing || existing.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }

      const updated: Task = {
        ...existing,
        title: input.title ?? existing.title,
        category: input.category ?? existing.category,
        basePoints: input.basePoints ?? existing.basePoints,
        type: input.type ?? existing.type,
        status: input.status ?? existing.status,
        updatedAt: new Date().toISOString(),
      };
      taskStore.set(taskId, updated);
      return { ...updated };
    },

    async archiveForUser(userId, taskId) {
      const member = getMemberOrThrow(userId);
      const existing = taskStore.get(taskId);
      if (!existing || existing.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }

      const archived: Task = {
        ...existing,
        status: "archived",
        updatedAt: new Date().toISOString(),
      };
      taskStore.set(taskId, archived);
      return { ...archived };
    },

    async completeForUser(userId, taskId) {
      const member = getMemberOrThrow(userId);
      const task = taskStore.get(taskId);
      if (!task || task.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }
      if (task.status !== "active") {
        throw new TaskNotCompletableError("Only active tasks can be completed");
      }
      if (task.type === "compound") {
        throw new TaskNotCompletableError(
          "Compound tasks must be completed via their checklist items",
        );
      }

      const companionRecord = member.companionId
        ? companionStore.get(member.companionId)
        : undefined;
      const companionSummary = mapCompanionSummary(companionRecord);
      const points = calculateTaskPoints({
        basePoints: task.basePoints,
        taskCategory: task.category,
        companionAffinity: companionSummary?.affinityCategory ?? null,
        bonusRate: companionSummary?.bonusRate,
      });
      const xpEarned = pointsToXp(points.pointsEarned);

      const taskLog: TaskLog = {
        id: randomUUID(),
        taskId: task.id,
        memberId: member.id,
        pointsEarned: points.pointsEarned,
        coinsEarned: points.coinsEarned,
        completedAt: new Date().toISOString(),
      };
      taskLogList.push(taskLog);

      const updatedMember: Member = {
        ...member,
        xp: member.xp + xpEarned,
        coins: member.coins + points.coinsEarned,
        companion: companionSummary,
      };
      memberByUserId.set(userId, updatedMember);

      return {
        task: { ...task },
        taskLog,
        points,
        member: { ...updatedMember },
      };
    },
  };
}
