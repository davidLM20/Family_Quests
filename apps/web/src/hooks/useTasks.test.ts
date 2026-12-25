import type { Task } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "../lib/query-client.js";
import {
  applyOptimisticArchiveTask,
  applyOptimisticCompleteTask,
  applyOptimisticCreateTask,
  applyOptimisticUpdateTask,
  type MemberBalance,
  memberBalanceQueryKey,
  reconcileCreatedTask,
  reconcileMemberBalance,
  rollbackMemberBalance,
  rollbackTasksCache,
  tasksQueryKey,
} from "./useTasks.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const TASK_1_ID = "33333333-3333-4333-8333-333333333331";
const TASK_2_ID = "33333333-3333-4333-8333-333333333332";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const INITIAL_TASKS: Task[] = [
  {
    id: TASK_1_ID,
    householdId: HOUSEHOLD_ID,
    title: "Lavar platos",
    category: "Cocina",
    type: "simple",
    basePoints: 15,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: TASK_2_ID,
    householdId: HOUSEHOLD_ID,
    title: "Barrer sala",
    category: "Limpieza",
    type: "simple",
    basePoints: 20,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

describe("useTasks optimistic QueryClient helpers", () => {
  it("crea una tarea optimistamente, reconcilia con la respuesta real y revierte al fallar", () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(tasksQueryKey(HOUSEHOLD_ID), INITIAL_TASKS);

    const { previousTasks, optimisticTask } = applyOptimisticCreateTask(
      queryClient,
      HOUSEHOLD_ID,
      {
        title: "  Sacar basura  ",
        category: "Limpieza",
        basePoints: 10,
      },
      "temp-task-id",
    );

    const optimisticList = queryClient.getQueryData<Task[]>(
      tasksQueryKey(HOUSEHOLD_ID),
    );
    expect(optimisticList).toHaveLength(3);
    expect(optimisticList?.[0]?.id).toBe("temp-task-id");
    expect(optimisticList?.[0]?.title).toBe("Sacar basura");
    expect(optimisticList?.[0]?.type).toBe("simple");

    // Simular rollback ante error
    rollbackTasksCache(queryClient, HOUSEHOLD_ID, previousTasks);
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID)),
    ).toEqual(INITIAL_TASKS);

    // Re-aplicar y reconciliar con tarea del servidor
    applyOptimisticCreateTask(
      queryClient,
      HOUSEHOLD_ID,
      {
        title: "Sacar basura",
        category: "Limpieza",
        basePoints: 10,
      },
      optimisticTask.id,
    );

    const serverTask: Task = {
      ...optimisticTask,
      id: "44444444-4444-4444-8444-444444444444",
    };
    reconcileCreatedTask(
      queryClient,
      HOUSEHOLD_ID,
      optimisticTask.id,
      serverTask,
    );

    const reconciledList = queryClient.getQueryData<Task[]>(
      tasksQueryKey(HOUSEHOLD_ID),
    );
    expect(reconciledList?.map((t) => t.id)).toEqual([
      serverTask.id,
      TASK_1_ID,
      TASK_2_ID,
    ]);
  });

  it("edita y archiva tareas optimistamente y revierte el snapshot exacto al fallar", () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(tasksQueryKey(HOUSEHOLD_ID), INITIAL_TASKS);

    const editSnapshot = applyOptimisticUpdateTask(
      queryClient,
      HOUSEHOLD_ID,
      TASK_1_ID,
      { title: "Lavar ollas", basePoints: 25 },
    );

    const afterEdit = queryClient.getQueryData<Task[]>(
      tasksQueryKey(HOUSEHOLD_ID),
    );
    expect(afterEdit?.[0]?.title).toBe("Lavar ollas");
    expect(afterEdit?.[0]?.basePoints).toBe(25);

    rollbackTasksCache(queryClient, HOUSEHOLD_ID, editSnapshot.previousTasks);
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID)),
    ).toEqual(INITIAL_TASKS);

    const archiveSnapshot = applyOptimisticArchiveTask(
      queryClient,
      HOUSEHOLD_ID,
      TASK_2_ID,
    );
    expect(
      queryClient
        .getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID))
        ?.map((t) => t.id),
    ).toEqual([TASK_1_ID]);

    rollbackTasksCache(
      queryClient,
      HOUSEHOLD_ID,
      archiveSnapshot.previousTasks,
    );
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID)),
    ).toEqual(INITIAL_TASKS);
  });

  it("actualiza optimistamente xp/coins al completar (con afinidad +20%), revierte ante error y reconcilia con el servidor", () => {
    const queryClient = createQueryClient();
    const initialBalance: MemberBalance = { xp: 30, coins: 12 };
    queryClient.setQueryData(
      memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      initialBalance,
    );

    const kitchenTask = INITIAL_TASKS[0];
    expect(kitchenTask).toBeDefined();
    if (!kitchenTask) {
      return;
    }

    const { previousBalance, estimatedPoints, nextBalance } =
      applyOptimisticCompleteTask(queryClient, {
        householdId: HOUSEHOLD_ID,
        memberId: MEMBER_ID,
        task: kitchenTask,
        companionAffinity: "Cocina",
      });

    expect(estimatedPoints.bonusApplied).toBe(true);
    expect(estimatedPoints.pointsEarned).toBe(18);
    expect(nextBalance).toEqual({ xp: 48, coins: 30 });
    expect(
      queryClient.getQueryData<MemberBalance>(
        memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      ),
    ).toEqual({ xp: 48, coins: 30 });

    // Rollback ante fallo
    rollbackMemberBalance(
      queryClient,
      HOUSEHOLD_ID,
      MEMBER_ID,
      previousBalance,
    );
    expect(
      queryClient.getQueryData<MemberBalance>(
        memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      ),
    ).toEqual(initialBalance);

    // Reconciliación con respuesta autoritativa del servidor
    reconcileMemberBalance(queryClient, HOUSEHOLD_ID, {
      id: MEMBER_ID,
      xp: 50,
      coins: 32,
    });
    expect(
      queryClient.getQueryData<MemberBalance>(
        memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      ),
    ).toEqual({ xp: 50, coins: 32 });
  });
});
