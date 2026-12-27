import { randomUUID } from "node:crypto";
import {
  type AddTaskItemResponse,
  type CompanionSummary,
  type CompleteTaskResponse,
  type CreateTaskItemInput,
  calculateCompoundMissionProgress,
  calculateTaskPoints,
  type ListTasksQuery,
  type Member,
  pointsToXp,
  type Task,
  type TaskCategory,
  type TaskItem,
  type TaskLog,
  type TaskPointsResult,
  type TaskType,
  type ToggleTaskItemInput,
  type ToggleTaskItemResponse,
  taskCategorySchema,
  taskStatusSchema,
  taskTypeSchema,
  type UpdateTaskInput,
} from "@family-quests/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import {
  companions,
  members,
  taskItems,
  taskLogs,
  tasks,
} from "../db/schema.js";
import { mapCompanionSummary } from "./household.js";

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

export class TaskItemNotFoundError extends Error {
  constructor() {
    super("Task item not found");
    this.name = "TaskItemNotFoundError";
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
  items?: CreateTaskItemInput[];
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
  addItemForUser(
    userId: string,
    taskId: string,
    input: CreateTaskItemInput,
  ): Promise<AddTaskItemResponse>;
  toggleItemForUser(
    userId: string,
    taskId: string,
    itemId: string,
    input: ToggleTaskItemInput,
  ): Promise<ToggleTaskItemResponse>;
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
  getMemberById(memberId: string): Member | undefined;
  listTaskLogs(taskId?: string): TaskLog[];
}

interface StoredTaskItem extends TaskItem {
  rewardedAt: string | null;
}

function mapTask(row: typeof tasks.$inferSelect, items?: TaskItem[]): Task {
  const mapped: Task = {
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
  if (items !== undefined) {
    mapped.items = items;
  }
  return mapped;
}

function mapTaskItem(row: typeof taskItems.$inferSelect): TaskItem {
  return {
    id: row.id,
    taskId: row.taskId,
    label: row.label,
    completedBy: row.completedBy,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublicTaskItem(item: StoredTaskItem): TaskItem {
  return {
    id: item.id,
    taskId: item.taskId,
    label: item.label,
    completedBy: item.completedBy,
    completedAt: item.completedAt,
    createdAt: item.createdAt,
  };
}

function sortTaskItems<T extends { createdAt: string; id: string }>(
  items: ReadonlyArray<T>,
): T[] {
  return [...items].sort((a, b) => {
    const byDate = a.createdAt.localeCompare(b.createdAt);
    return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
  });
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
  type DbExecutor = Pick<Database, "select">;

  const getMemberOrThrow = async (executor: DbExecutor, userId: string) => {
    const [member] = await executor
      .select()
      .from(members)
      .where(eq(members.userId, userId))
      .limit(1);

    if (!member) {
      throw new HouseholdMembershipRequiredError();
    }

    return member;
  };

  const loadCompanionSummary = async (
    executor: DbExecutor,
    companionId: string | null,
  ): Promise<CompanionSummary | null> => {
    if (!companionId) {
      return null;
    }
    const [companion] = await executor
      .select()
      .from(companions)
      .where(eq(companions.id, companionId))
      .limit(1);
    return companion ? mapCompanionSummary(companion) : null;
  };

  const loadTaskItems = async (
    executor: DbExecutor,
    taskId: string,
  ): Promise<TaskItem[]> => {
    const rows = await executor
      .select()
      .from(taskItems)
      .where(eq(taskItems.taskId, taskId))
      .orderBy(asc(taskItems.createdAt), asc(taskItems.id));
    return rows.map(mapTaskItem);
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

      const compoundIds = rows
        .filter((row) => row.type === "compound")
        .map((row) => row.id);

      const itemsByTaskId = new Map<string, TaskItem[]>();
      if (compoundIds.length > 0) {
        const itemRows = await db
          .select()
          .from(taskItems)
          .where(inArray(taskItems.taskId, compoundIds))
          .orderBy(asc(taskItems.createdAt), asc(taskItems.id));

        for (const itemRow of itemRows) {
          const list = itemsByTaskId.get(itemRow.taskId) ?? [];
          list.push(mapTaskItem(itemRow));
          itemsByTaskId.set(itemRow.taskId, list);
        }
      }

      return rows.map((row) =>
        row.type === "compound"
          ? mapTask(row, itemsByTaskId.get(row.id) ?? [])
          : mapTask(row),
      );
    },

    async createForUser(userId, input) {
      const db = getDbInstance();

      if (input.type === "compound") {
        return db.transaction(async (tx) => {
          const member = await getMemberOrThrow(tx, userId);

          const [created] = await tx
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

          const initialItems = input.items ?? [];
          let createdItems: TaskItem[] = [];
          if (initialItems.length > 0) {
            const baseMs = Date.now();
            const inserted = await tx
              .insert(taskItems)
              .values(
                initialItems.map((item, index) => ({
                  taskId: created.id,
                  label: item.label,
                  createdAt: new Date(baseMs + index),
                })),
              )
              .returning();
            createdItems = sortTaskItems(inserted.map(mapTaskItem));
          }

          return mapTask(created, createdItems);
        });
      }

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

      return db.transaction(async (tx) => {
        const member = await getMemberOrThrow(tx, userId);

        const [existing] = await tx
          .select()
          .from(tasks)
          .where(
            and(
              eq(tasks.id, taskId),
              eq(tasks.householdId, member.householdId),
            ),
          )
          .limit(1)
          .for("update");

        if (!existing) {
          throw new TaskNotFoundError();
        }

        // Impide reabrir misiones completadas (antifarming de bono de cierre) o mutar type.
        if (
          existing.status === "completed" &&
          input.status !== undefined &&
          input.status !== "completed"
        ) {
          throw new TaskNotCompletableError(
            "Completed tasks cannot be reopened or have their status changed",
          );
        }
        if (input.type !== undefined && input.type !== existing.type) {
          throw new TaskNotCompletableError("Task type cannot be changed");
        }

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
        if (input.status !== undefined) {
          updates.status = input.status;
        }

        const [updated] = await tx
          .update(tasks)
          .set(updates)
          .where(
            and(
              eq(tasks.id, taskId),
              eq(tasks.householdId, member.householdId),
            ),
          )
          .returning();

        if (!updated) {
          throw new TaskNotFoundError();
        }

        if (updated.type === "compound") {
          const items = await loadTaskItems(tx, updated.id);
          return mapTask(updated, items);
        }

        return mapTask(updated);
      });
    },

    async archiveForUser(userId, taskId) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        const member = await getMemberOrThrow(tx, userId);

        const [existing] = await tx
          .select()
          .from(tasks)
          .where(
            and(
              eq(tasks.id, taskId),
              eq(tasks.householdId, member.householdId),
            ),
          )
          .limit(1)
          .for("update");

        if (!existing) {
          throw new TaskNotFoundError();
        }

        if (existing.status === "completed") {
          throw new TaskNotCompletableError(
            "Completed tasks cannot be archived",
          );
        }

        const [archived] = await tx
          .update(tasks)
          .set({
            status: "archived",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(tasks.id, taskId),
              eq(tasks.householdId, member.householdId),
            ),
          )
          .returning();

        if (!archived) {
          throw new TaskNotFoundError();
        }

        if (archived.type === "compound") {
          const items = await loadTaskItems(tx, archived.id);
          return mapTask(archived, items);
        }

        return mapTask(archived);
      });
    },

    async completeForUser(userId, taskId) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        const member = await getMemberOrThrow(tx, userId);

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

        const companionSummary = await loadCompanionSummary(
          tx,
          member.companionId,
        );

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

    async addItemForUser(userId, taskId, input) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        const member = await getMemberOrThrow(tx, userId);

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
          .for("update");

        if (!taskRow) {
          throw new TaskNotFoundError();
        }

        if (taskRow.type !== "compound" || taskRow.status !== "active") {
          throw new TaskNotCompletableError(
            "Items can only be added to active compound tasks",
          );
        }

        const existingItems = await loadTaskItems(tx, taskRow.id);
        const nextCreatedAtMs =
          existingItems.length > 0
            ? Math.max(
                Date.now(),
                ...existingItems.map((i) => Date.parse(i.createdAt) + 1),
              )
            : Date.now();

        const [createdItemRow] = await tx
          .insert(taskItems)
          .values({
            taskId: taskRow.id,
            label: input.label,
            createdAt: new Date(nextCreatedAtMs),
          })
          .returning();

        if (!createdItemRow) {
          throw new Error("Failed to create task item");
        }

        const createdItem = mapTaskItem(createdItemRow);
        const items = sortTaskItems([...existingItems, createdItem]);
        const progress = calculateCompoundMissionProgress({
          basePoints: taskRow.basePoints,
          items,
        });

        return {
          task: mapTask(taskRow, items),
          item: createdItem,
          progress,
        };
      });
    },

    async toggleItemForUser(userId, taskId, itemId, input) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        const member = await getMemberOrThrow(tx, userId);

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
          .for("update");

        if (!taskRow) {
          throw new TaskNotFoundError();
        }

        if (taskRow.type !== "compound" || taskRow.status !== "active") {
          throw new TaskNotCompletableError(
            "Items can only be toggled on active compound tasks",
          );
        }

        const itemRows = await tx
          .select()
          .from(taskItems)
          .where(eq(taskItems.taskId, taskRow.id))
          .orderBy(asc(taskItems.createdAt), asc(taskItems.id));

        const targetRow = itemRows.find((row) => row.id === itemId);
        if (!targetRow) {
          throw new TaskItemNotFoundError();
        }

        const companionSummary = await loadCompanionSummary(
          tx,
          member.companionId,
        );

        const alreadyCompleted = targetRow.completedBy !== null;
        if (input.completed === alreadyCompleted) {
          const items = itemRows.map(mapTaskItem);
          const progress = calculateCompoundMissionProgress({
            basePoints: taskRow.basePoints,
            items,
          });
          return {
            task: mapTask(taskRow, items),
            item: mapTaskItem(targetRow),
            progress,
            points: null,
            member: mapMember(member, companionSummary),
          };
        }

        const now = new Date();
        const taskCategory = taskCategorySchema.parse(taskRow.category);

        if (!input.completed) {
          const [updatedItemRow] = await tx
            .update(taskItems)
            .set({
              completedBy: null,
              completedAt: null,
            })
            .where(eq(taskItems.id, targetRow.id))
            .returning();

          if (!updatedItemRow) {
            throw new Error("Failed to update task item");
          }

          const updatedItems = itemRows.map((row) =>
            row.id === updatedItemRow.id
              ? mapTaskItem(updatedItemRow)
              : mapTaskItem(row),
          );
          const progress = calculateCompoundMissionProgress({
            basePoints: taskRow.basePoints,
            items: updatedItems,
          });

          return {
            task: mapTask(taskRow, updatedItems),
            item: mapTaskItem(updatedItemRow),
            progress,
            points: null,
            member: mapMember(member, companionSummary),
          };
        }

        const nextItems = itemRows.map((row) =>
          row.id === targetRow.id
            ? {
                ...mapTaskItem(row),
                completedBy: member.id,
                completedAt: now.toISOString(),
              }
            : mapTaskItem(row),
        );
        const progress = calculateCompoundMissionProgress({
          basePoints: taskRow.basePoints,
          items: nextItems,
        });

        let awardedPoints: TaskPointsResult | null = null;
        const shouldReward = targetRow.rewardedAt === null;

        const [updatedItemRow] = await tx
          .update(taskItems)
          .set({
            completedBy: member.id,
            completedAt: now,
            ...(shouldReward ? { rewardedAt: now } : {}),
          })
          .where(eq(taskItems.id, targetRow.id))
          .returning();

        if (!updatedItemRow) {
          throw new Error("Failed to update task item");
        }

        if (shouldReward) {
          awardedPoints = calculateTaskPoints({
            basePoints: progress.itemBasePoints,
            taskCategory,
            companionAffinity: companionSummary?.affinityCategory ?? null,
            bonusRate: companionSummary?.bonusRate,
          });
          const xpEarned = pointsToXp(awardedPoints.pointsEarned);

          await tx.insert(taskLogs).values({
            taskId: taskRow.id,
            memberId: member.id,
            pointsEarned: awardedPoints.pointsEarned,
            coinsEarned: awardedPoints.coinsEarned,
            completedAt: now,
          });

          await tx
            .update(members)
            .set({
              xp: sql`${members.xp} + ${xpEarned}`,
              coins: sql`${members.coins} + ${awardedPoints.coinsEarned}`,
            })
            .where(eq(members.id, member.id));
        }

        let latestTaskRow = taskRow;
        if (progress.isCompleted) {
          const [completedTaskRow] = await tx
            .update(tasks)
            .set({
              status: "completed",
              updatedAt: now,
            })
            .where(eq(tasks.id, taskRow.id))
            .returning();

          if (!completedTaskRow) {
            throw new Error("Failed to complete compound task");
          }
          latestTaskRow = completedTaskRow;

          // Ordenar por memberId garantiza orden determinista de locks en PostgreSQL y evita deadlocks.
          const sortedPayouts = [...progress.payouts].sort((a, b) =>
            a.memberId.localeCompare(b.memberId),
          );
          for (const payout of sortedPayouts) {
            if (payout.bonusPoints <= 0) {
              continue;
            }
            const bonusXp = pointsToXp(payout.bonusPoints);
            await tx.insert(taskLogs).values({
              taskId: taskRow.id,
              memberId: payout.memberId,
              pointsEarned: payout.bonusPoints,
              coinsEarned: payout.bonusPoints,
              completedAt: now,
            });
            await tx
              .update(members)
              .set({
                xp: sql`${members.xp} + ${bonusXp}`,
                coins: sql`${members.coins} + ${payout.bonusPoints}`,
              })
              .where(eq(members.id, payout.memberId));
          }
        }

        const [latestMember] = await tx
          .select()
          .from(members)
          .where(eq(members.id, member.id))
          .limit(1);

        if (!latestMember) {
          throw new Error("Failed to load updated member");
        }

        return {
          task: mapTask(latestTaskRow, nextItems),
          item: mapTaskItem(updatedItemRow),
          progress,
          points: awardedPoints,
          member: mapMember(latestMember, companionSummary),
        };
      });
    },
  };
}

export function createInMemoryTaskRepository(): InMemoryTaskRepository {
  const memberByUserId = new Map<string, Member>();
  const memberById = new Map<string, Member>();
  const companionStore = new Map<string, CompanionRecord>();
  const taskStore = new Map<string, Task>();
  const taskItemStore = new Map<string, StoredTaskItem[]>();
  const taskLogList: TaskLog[] = [];

  const getMemberOrThrow = (userId: string): Member => {
    const member = memberByUserId.get(userId);
    if (!member) {
      throw new HouseholdMembershipRequiredError();
    }
    return member;
  };

  const getSortedPublicItems = (taskId: string): TaskItem[] => {
    const stored = taskItemStore.get(taskId) ?? [];
    return sortTaskItems(stored).map(toPublicTaskItem);
  };

  const hydrateTask = (task: Task): Task => {
    if (task.type === "compound") {
      return {
        ...task,
        items: getSortedPublicItems(task.id),
      };
    }
    return { ...task };
  };

  const saveMember = (member: Member): void => {
    const copy = { ...member };
    memberByUserId.set(copy.userId, copy);
    memberById.set(copy.id, copy);
  };

  return {
    seedMember(member) {
      saveMember(member);
    },

    seedCompanion(companion) {
      companionStore.set(companion.id, { ...companion });
    },

    getMemberById(memberId) {
      const member = memberById.get(memberId);
      return member ? { ...member } : undefined;
    },

    listTaskLogs(taskId) {
      const logs = taskId
        ? taskLogList.filter((log) => log.taskId === taskId)
        : taskLogList;
      return logs.map((log) => ({ ...log }));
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
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(hydrateTask);
    },

    async createForUser(userId, input) {
      const member = getMemberOrThrow(userId);
      const baseMs = Date.now();
      const now = new Date(baseMs).toISOString();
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

      if (input.type === "compound") {
        const initialItems: StoredTaskItem[] = (input.items ?? []).map(
          (item, index) => ({
            id: randomUUID(),
            taskId: task.id,
            label: item.label,
            completedBy: null,
            completedAt: null,
            rewardedAt: null,
            createdAt: new Date(baseMs + index).toISOString(),
          }),
        );
        taskItemStore.set(task.id, initialItems);
      }

      return hydrateTask(task);
    },

    async updateForUser(userId, taskId, input) {
      const member = getMemberOrThrow(userId);
      const existing = taskStore.get(taskId);
      if (!existing || existing.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }
      if (
        existing.status === "completed" &&
        input.status !== undefined &&
        input.status !== "completed"
      ) {
        throw new TaskNotCompletableError(
          "Completed tasks cannot be reopened or have their status changed",
        );
      }
      if (input.type !== undefined && input.type !== existing.type) {
        throw new TaskNotCompletableError("Task type cannot be changed");
      }

      const updated: Task = {
        ...existing,
        title: input.title ?? existing.title,
        category: input.category ?? existing.category,
        basePoints: input.basePoints ?? existing.basePoints,
        status: input.status ?? existing.status,
        updatedAt: new Date().toISOString(),
      };
      taskStore.set(taskId, updated);
      return hydrateTask(updated);
    },

    async archiveForUser(userId, taskId) {
      const member = getMemberOrThrow(userId);
      const existing = taskStore.get(taskId);
      if (!existing || existing.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }
      if (existing.status === "completed") {
        throw new TaskNotCompletableError("Completed tasks cannot be archived");
      }

      const archived: Task = {
        ...existing,
        status: "archived",
        updatedAt: new Date().toISOString(),
      };
      taskStore.set(taskId, archived);
      return hydrateTask(archived);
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
      saveMember(updatedMember);

      return {
        task: { ...task },
        taskLog,
        points,
        member: { ...updatedMember },
      };
    },

    async addItemForUser(userId, taskId, input) {
      const member = getMemberOrThrow(userId);
      const task = taskStore.get(taskId);
      if (!task || task.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }
      if (task.type !== "compound" || task.status !== "active") {
        throw new TaskNotCompletableError(
          "Items can only be added to active compound tasks",
        );
      }

      const existingItems = taskItemStore.get(task.id) ?? [];
      const lastMs =
        existingItems.length > 0
          ? Math.max(
              Date.now(),
              ...existingItems.map((i) => Date.parse(i.createdAt) + 1),
            )
          : Date.now();
      const createdItem: StoredTaskItem = {
        id: randomUUID(),
        taskId: task.id,
        label: input.label,
        completedBy: null,
        completedAt: null,
        rewardedAt: null,
        createdAt: new Date(lastMs).toISOString(),
      };
      taskItemStore.set(task.id, [...existingItems, createdItem]);

      const items = getSortedPublicItems(task.id);
      const progress = calculateCompoundMissionProgress({
        basePoints: task.basePoints,
        items,
      });

      return {
        task: { ...task, items },
        item: toPublicTaskItem(createdItem),
        progress,
      };
    },

    async toggleItemForUser(userId, taskId, itemId, input) {
      const member = getMemberOrThrow(userId);
      const task = taskStore.get(taskId);
      if (!task || task.householdId !== member.householdId) {
        throw new TaskNotFoundError();
      }
      if (task.type !== "compound" || task.status !== "active") {
        throw new TaskNotCompletableError(
          "Items can only be toggled on active compound tasks",
        );
      }

      const storedItems = taskItemStore.get(task.id) ?? [];
      const targetIndex = storedItems.findIndex((item) => item.id === itemId);
      if (targetIndex === -1) {
        throw new TaskItemNotFoundError();
      }
      const targetItem = storedItems[targetIndex];
      if (!targetItem) {
        throw new TaskItemNotFoundError();
      }

      const companionRecord = member.companionId
        ? companionStore.get(member.companionId)
        : undefined;
      const companionSummary = mapCompanionSummary(companionRecord);

      const alreadyCompleted = targetItem.completedBy !== null;
      if (input.completed === alreadyCompleted) {
        const items = getSortedPublicItems(task.id);
        const progress = calculateCompoundMissionProgress({
          basePoints: task.basePoints,
          items,
        });
        return {
          task: { ...task, items },
          item: toPublicTaskItem(targetItem),
          progress,
          points: null,
          member: { ...member, companion: companionSummary },
        };
      }

      const now = new Date().toISOString();
      if (!input.completed) {
        const updatedItem: StoredTaskItem = {
          ...targetItem,
          completedBy: null,
          completedAt: null,
        };
        const nextStored = storedItems.map((item, index) =>
          index === targetIndex ? updatedItem : item,
        );
        taskItemStore.set(task.id, nextStored);

        const items = getSortedPublicItems(task.id);
        const progress = calculateCompoundMissionProgress({
          basePoints: task.basePoints,
          items,
        });
        return {
          task: { ...task, items },
          item: toPublicTaskItem(updatedItem),
          progress,
          points: null,
          member: { ...member, companion: companionSummary },
        };
      }

      const shouldReward = targetItem.rewardedAt === null;
      const updatedItem: StoredTaskItem = {
        ...targetItem,
        completedBy: member.id,
        completedAt: now,
        rewardedAt: shouldReward ? now : targetItem.rewardedAt,
      };
      const nextStored = storedItems.map((item, index) =>
        index === targetIndex ? updatedItem : item,
      );
      taskItemStore.set(task.id, nextStored);

      const items = getSortedPublicItems(task.id);
      const progress = calculateCompoundMissionProgress({
        basePoints: task.basePoints,
        items,
      });

      let awardedPoints: TaskPointsResult | null = null;
      if (shouldReward) {
        awardedPoints = calculateTaskPoints({
          basePoints: progress.itemBasePoints,
          taskCategory: task.category,
          companionAffinity: companionSummary?.affinityCategory ?? null,
          bonusRate: companionSummary?.bonusRate,
        });
        const xpEarned = pointsToXp(awardedPoints.pointsEarned);
        taskLogList.push({
          id: randomUUID(),
          taskId: task.id,
          memberId: member.id,
          pointsEarned: awardedPoints.pointsEarned,
          coinsEarned: awardedPoints.coinsEarned,
          completedAt: now,
        });

        const currentActor = memberById.get(member.id) ?? member;
        saveMember({
          ...currentActor,
          xp: currentActor.xp + xpEarned,
          coins: currentActor.coins + awardedPoints.coinsEarned,
          companion: companionSummary,
        });
      }

      let latestTask = task;
      if (progress.isCompleted) {
        latestTask = {
          ...task,
          status: "completed",
          updatedAt: now,
        };
        taskStore.set(task.id, latestTask);

        for (const payout of progress.payouts) {
          if (payout.bonusPoints <= 0) {
            continue;
          }
          const bonusXp = pointsToXp(payout.bonusPoints);
          taskLogList.push({
            id: randomUUID(),
            taskId: task.id,
            memberId: payout.memberId,
            pointsEarned: payout.bonusPoints,
            coinsEarned: payout.bonusPoints,
            completedAt: now,
          });
          const contributor = memberById.get(payout.memberId);
          if (contributor) {
            saveMember({
              ...contributor,
              xp: contributor.xp + bonusXp,
              coins: contributor.coins + payout.bonusPoints,
            });
          }
        }
      }

      const latestMember = memberById.get(member.id) ?? member;
      return {
        task: { ...latestTask, items },
        item: toPublicTaskItem(updatedItem),
        progress,
        points: awardedPoints,
        member: { ...latestMember, companion: companionSummary },
      };
    },
  };
}
