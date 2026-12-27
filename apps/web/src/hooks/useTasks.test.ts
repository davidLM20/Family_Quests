import type { Task } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "../lib/query-client.js";
import {
  applyMemberBalanceDelta,
  applyOptimisticAddTaskItem,
  applyOptimisticArchiveTask,
  applyOptimisticCompleteTask,
  applyOptimisticCreateTask,
  applyOptimisticToggleTaskItem,
  applyOptimisticUpdateTask,
  type MemberBalance,
  memberBalanceQueryKey,
  pickLatestMemberBalance,
  reconcileCreatedTask,
  reconcileMemberBalance,
  reconcileTask,
  rollbackMemberBalanceByDelta,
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

    rollbackTasksCache(queryClient, HOUSEHOLD_ID, previousTasks);
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID)),
    ).toEqual(INITIAL_TASKS);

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

  it("actualiza optimistamente xp/coins al completar, revierte por delta sin borrar completados concurrentes y reconcilia fuera de orden", () => {
    const queryClient = createQueryClient();
    const initialBalance: MemberBalance = { xp: 30, coins: 12 };
    queryClient.setQueryData(
      memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      initialBalance,
    );

    const kitchenTask = INITIAL_TASKS[0];
    const cleanTask = INITIAL_TASKS[1];
    expect(kitchenTask).toBeDefined();
    expect(cleanTask).toBeDefined();
    if (!kitchenTask || !cleanTask) {
      return;
    }

    // Dos completados 1-tap concurrentes: +18 (con afinidad Cocina) y +20 (Limpieza)
    const tap1 = applyOptimisticCompleteTask(queryClient, {
      householdId: HOUSEHOLD_ID,
      memberId: MEMBER_ID,
      task: kitchenTask,
      companionAffinity: "Cocina",
    });
    expect(tap1.estimatedPoints.bonusApplied).toBe(true);
    expect(tap1.xpDelta).toBe(18);
    expect(tap1.nextBalance).toEqual({ xp: 48, coins: 30 });

    const tap2 = applyOptimisticCompleteTask(queryClient, {
      householdId: HOUSEHOLD_ID,
      memberId: MEMBER_ID,
      task: cleanTask,
      companionAffinity: "Cocina",
    });
    expect(tap2.xpDelta).toBe(20);
    expect(tap2.nextBalance).toEqual({ xp: 68, coins: 50 });

    // Si tap1 falla después de que tap2 ya se aplicó, el rollback por delta conserva el +20 de tap2
    const afterPartialRollback = rollbackMemberBalanceByDelta(
      queryClient,
      HOUSEHOLD_ID,
      MEMBER_ID,
      { xp: tap1.xpDelta, coins: tap1.coinsDelta },
    );
    expect(afterPartialRollback).toEqual({ xp: 50, coins: 32 });

    // Respuestas fuera de orden: llega saldo más alto primero (68) y luego el anterior (48)
    const afterFirstResponse = pickLatestMemberBalance(null, {
      xp: 68,
      coins: 50,
    });
    const afterOutOfOrderResponse = pickLatestMemberBalance(
      afterFirstResponse,
      { xp: 48, coins: 30 },
    );
    expect(afterOutOfOrderResponse).toEqual({ xp: 68, coins: 50 });

    // Ajuste incremental de diferencia real vs estimada en vuelo y reconciliación final
    const adjusted = applyMemberBalanceDelta(
      queryClient,
      HOUSEHOLD_ID,
      MEMBER_ID,
      { xp: 3, coins: 3 },
    );
    expect(adjusted).toEqual({ xp: 53, coins: 35 });

    reconcileMemberBalance(queryClient, HOUSEHOLD_ID, {
      id: MEMBER_ID,
      xp: 68,
      coins: 50,
    });
    expect(
      queryClient.getQueryData<MemberBalance>(
        memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      ),
    ).toEqual({ xp: 68, coins: 50 });
  });

  it("prioriza fallbackBalance fresco de currentMember sobre caché obsoleto cuando preferFallbackBalance es true", () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID), {
      xp: 10,
      coins: 5,
    });

    const cleanTask = INITIAL_TASKS[1];
    expect(cleanTask).toBeDefined();
    if (!cleanTask) {
      return;
    }

    const result = applyOptimisticCompleteTask(queryClient, {
      householdId: HOUSEHOLD_ID,
      memberId: MEMBER_ID,
      task: cleanTask,
      fallbackBalance: { xp: 100, coins: 80 },
      preferFallbackBalance: true,
    });

    expect(result.nextBalance).toEqual({ xp: 120, coins: 100 });
  });

  it("usa bonusRate y affinityCategory del compañero equipado para estimar puntos exactos y revierte ante error", () => {
    const queryClient = createQueryClient();
    const initialBalance: MemberBalance = { xp: 40, coins: 20 };
    queryClient.setQueryData(
      memberBalanceQueryKey(HOUSEHOLD_ID, MEMBER_ID),
      initialBalance,
    );

    const kitchenTask = INITIAL_TASKS[0];
    expect(kitchenTask).toBeDefined();
    if (!kitchenTask) {
      return;
    }

    const optimistic = applyOptimisticCompleteTask(queryClient, {
      householdId: HOUSEHOLD_ID,
      memberId: MEMBER_ID,
      task: kitchenTask,
      companionAffinity: "Cocina",
      bonusRate: 0.4,
    });

    // 15 * 1.4 = 21
    expect(optimistic.estimatedPoints.bonusApplied).toBe(true);
    expect(optimistic.estimatedPoints.pointsEarned).toBe(21);
    expect(optimistic.nextBalance).toEqual({ xp: 61, coins: 41 });

    const rolledBack = rollbackMemberBalanceByDelta(
      queryClient,
      HOUSEHOLD_ID,
      MEMBER_ID,
      { xp: optimistic.xpDelta, coins: optimistic.coinsDelta },
      initialBalance,
    );
    expect(rolledBack).toEqual(initialBalance);
  });

  it("añade y marca ítems de misión compuesta optimistamente, revierte al fallar y retira la misión al cerrarse al 100%", () => {
    const queryClient = createQueryClient();
    const compoundId = "33333333-3333-4333-8333-333333333339";
    const item1Id = "44444444-4444-4444-8444-444444444441";
    const compoundTask: Task = {
      id: compoundId,
      householdId: HOUSEHOLD_ID,
      title: "Hacer mercado",
      category: "Compras",
      type: "compound",
      basePoints: 40,
      status: "active",
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      items: [
        {
          id: item1Id,
          taskId: compoundId,
          label: "Leche",
          completedBy: null,
          completedAt: null,
          createdAt: TIMESTAMP,
        },
      ],
    };
    queryClient.setQueryData(tasksQueryKey(HOUSEHOLD_ID), [compoundTask]);

    // Añadir ítem optimistamente y revertir
    const addSnap = applyOptimisticAddTaskItem(
      queryClient,
      HOUSEHOLD_ID,
      compoundId,
      { label: "  Pan  " },
      "temp-item-id",
    );
    const afterAdd = queryClient.getQueryData<Task[]>(
      tasksQueryKey(HOUSEHOLD_ID),
    );
    expect(afterAdd?.[0]?.items?.map((i) => i.label)).toEqual(["Leche", "Pan"]);

    rollbackTasksCache(queryClient, HOUSEHOLD_ID, addSnap.previousTasks);
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID))?.[0]?.items,
    ).toHaveLength(1);

    // Marcar ítem optimistamente y revertir
    const toggleSnap = applyOptimisticToggleTaskItem(
      queryClient,
      HOUSEHOLD_ID,
      compoundId,
      item1Id,
      true,
      MEMBER_ID,
    );
    const afterToggle = queryClient.getQueryData<Task[]>(
      tasksQueryKey(HOUSEHOLD_ID),
    );
    expect(afterToggle?.[0]?.items?.[0]?.completedBy).toBe(MEMBER_ID);
    expect(afterToggle?.[0]?.items?.[0]?.completedAt).not.toBeNull();

    rollbackTasksCache(queryClient, HOUSEHOLD_ID, toggleSnap.previousTasks);
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID))?.[0]
        ?.items?.[0]?.completedBy,
    ).toBeNull();

    // Reconciliar cierre al 100% -> retira la misión de la lista activa
    reconcileTask(queryClient, HOUSEHOLD_ID, {
      ...compoundTask,
      status: "completed",
    });
    expect(
      queryClient.getQueryData<Task[]>(tasksQueryKey(HOUSEHOLD_ID)),
    ).toEqual([]);
  });
});
