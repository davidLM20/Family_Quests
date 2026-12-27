import {
  type CompanionAffinity,
  type CompanionSummary,
  type CreateTaskInput,
  type CreateTaskItemInput,
  calculateTaskPoints,
  createTaskInputSchema,
  createTaskItemInputSchema,
  type Member,
  pointsToXp,
  type Task,
  type TaskItem,
  type TaskPointsResult,
  type UpdateTaskInput,
} from "@family-quests/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  addTaskItem,
  archiveTask,
  completeTask,
  createTask,
  listTasks,
  toggleTaskItem,
  updateTask,
} from "../api/tasks.js";

export interface MemberBalance {
  xp: number;
  coins: number;
}

export function tasksQueryKey(householdId: string) {
  return ["tasks", householdId] as const;
}

export function memberBalanceQueryKey(householdId: string, memberId: string) {
  return ["member-balance", householdId, memberId] as const;
}

export function applyOptimisticCreateTask(
  queryClient: QueryClient,
  householdId: string,
  input: CreateTaskInput,
  tempId: string = crypto.randomUUID(),
): { previousTasks: Task[] | undefined; optimisticTask: Task } {
  const parsed = createTaskInputSchema.parse(input);
  const queryKey = tasksQueryKey(householdId);
  const previousTasks = queryClient.getQueryData<Task[]>(queryKey);
  const now = new Date().toISOString();

  const optimisticTask: Task = {
    id: tempId,
    householdId,
    title: parsed.title,
    category: parsed.category,
    type: parsed.type,
    basePoints: parsed.basePoints,
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...(parsed.type === "compound"
      ? {
          items: (parsed.items ?? []).map((item) => ({
            id: crypto.randomUUID(),
            taskId: tempId,
            label: item.label,
            completedBy: null,
            completedAt: null,
            createdAt: now,
          })),
        }
      : {}),
  };

  queryClient.setQueryData<Task[]>(queryKey, [
    optimisticTask,
    ...(previousTasks ?? []),
  ]);

  return { previousTasks, optimisticTask };
}

export function reconcileCreatedTask(
  queryClient: QueryClient,
  householdId: string,
  tempId: string,
  createdTask: Task,
): void {
  const queryKey = tasksQueryKey(householdId);
  queryClient.setQueryData<Task[]>(queryKey, (current = []) => {
    const replaced = current.some((task) => task.id === tempId);
    if (!replaced) {
      return [createdTask, ...current];
    }
    return current.map((task) => (task.id === tempId ? createdTask : task));
  });
}

export function applyOptimisticUpdateTask(
  queryClient: QueryClient,
  householdId: string,
  taskId: string,
  input: UpdateTaskInput,
): { previousTasks: Task[] | undefined } {
  const queryKey = tasksQueryKey(householdId);
  const previousTasks = queryClient.getQueryData<Task[]>(queryKey);
  const now = new Date().toISOString();

  if (previousTasks) {
    queryClient.setQueryData<Task[]>(
      queryKey,
      previousTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              title: input.title ?? task.title,
              category: input.category ?? task.category,
              basePoints: input.basePoints ?? task.basePoints,
              type: input.type ?? task.type,
              status: input.status ?? task.status,
              updatedAt: now,
            }
          : task,
      ),
    );
  }

  return { previousTasks };
}

export function reconcileTask(
  queryClient: QueryClient,
  householdId: string,
  updatedTask: Task,
): void {
  const queryKey = tasksQueryKey(householdId);
  queryClient.setQueryData<Task[]>(queryKey, (current = []) => {
    if (updatedTask.status !== "active") {
      return current.filter((task) => task.id !== updatedTask.id);
    }
    return current.map((task) =>
      task.id === updatedTask.id ? updatedTask : task,
    );
  });
}

export const reconcileUpdatedTask = reconcileTask;

export function applyOptimisticAddTaskItem(
  queryClient: QueryClient,
  householdId: string,
  taskId: string,
  input: CreateTaskItemInput,
  tempItemId: string = crypto.randomUUID(),
): { previousTasks: Task[] | undefined; optimisticItem: TaskItem } {
  const parsed = createTaskItemInputSchema.parse(input);
  const queryKey = tasksQueryKey(householdId);
  const previousTasks = queryClient.getQueryData<Task[]>(queryKey);
  const now = new Date().toISOString();

  const optimisticItem: TaskItem = {
    id: tempItemId,
    taskId,
    label: parsed.label,
    completedBy: null,
    completedAt: null,
    createdAt: now,
  };

  if (previousTasks) {
    queryClient.setQueryData<Task[]>(
      queryKey,
      previousTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              items: [...(task.items ?? []), optimisticItem],
              updatedAt: now,
            }
          : task,
      ),
    );
  }

  return { previousTasks, optimisticItem };
}

export function applyOptimisticToggleTaskItem(
  queryClient: QueryClient,
  householdId: string,
  taskId: string,
  itemId: string,
  completed: boolean,
  memberId: string | null,
): { previousTasks: Task[] | undefined } {
  const queryKey = tasksQueryKey(householdId);
  const previousTasks = queryClient.getQueryData<Task[]>(queryKey);
  const now = new Date().toISOString();

  if (previousTasks) {
    queryClient.setQueryData<Task[]>(
      queryKey,
      previousTasks.map((task) => {
        if (task.id !== taskId) {
          return task;
        }
        return {
          ...task,
          items: (task.items ?? []).map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  completedBy: completed ? memberId : null,
                  completedAt: completed ? now : null,
                }
              : item,
          ),
          updatedAt: now,
        };
      }),
    );
  }

  return { previousTasks };
}

export function applyOptimisticArchiveTask(
  queryClient: QueryClient,
  householdId: string,
  taskId: string,
): { previousTasks: Task[] | undefined } {
  const queryKey = tasksQueryKey(householdId);
  const previousTasks = queryClient.getQueryData<Task[]>(queryKey);

  if (previousTasks) {
    queryClient.setQueryData<Task[]>(
      queryKey,
      previousTasks.filter((task) => task.id !== taskId),
    );
  }

  return { previousTasks };
}

export function rollbackTasksCache(
  queryClient: QueryClient,
  householdId: string,
  previousTasks: Task[] | undefined,
): void {
  queryClient.setQueryData(tasksQueryKey(householdId), previousTasks);
}

export function applyMemberBalanceDelta(
  queryClient: QueryClient,
  householdId: string,
  memberId: string,
  delta: MemberBalance,
  fallbackBalance?: MemberBalance,
): MemberBalance {
  const balanceKey = memberBalanceQueryKey(householdId, memberId);
  const currentBalance = queryClient.getQueryData<MemberBalance>(balanceKey) ??
    fallbackBalance ?? { xp: 0, coins: 0 };

  const nextBalance: MemberBalance = {
    xp: Math.max(0, currentBalance.xp + delta.xp),
    coins: Math.max(0, currentBalance.coins + delta.coins),
  };

  queryClient.setQueryData<MemberBalance>(balanceKey, nextBalance);
  return nextBalance;
}

export function applyOptimisticCompleteTask(
  queryClient: QueryClient,
  params: {
    householdId: string;
    memberId: string;
    task: Task;
    companionAffinity?: CompanionAffinity | null;
    bonusRate?: number;
    fallbackBalance?: MemberBalance;
    preferFallbackBalance?: boolean;
  },
): {
  previousBalance: MemberBalance | undefined;
  xpDelta: number;
  coinsDelta: number;
  estimatedPoints: TaskPointsResult;
  nextBalance: MemberBalance;
} {
  const balanceKey = memberBalanceQueryKey(params.householdId, params.memberId);
  const previousBalance = queryClient.getQueryData<MemberBalance>(balanceKey);
  const baseBalance =
    params.preferFallbackBalance && params.fallbackBalance
      ? params.fallbackBalance
      : (previousBalance ?? params.fallbackBalance ?? { xp: 0, coins: 0 });

  const estimatedPoints = calculateTaskPoints({
    basePoints: params.task.basePoints,
    taskCategory: params.task.category,
    companionAffinity: params.companionAffinity,
    bonusRate: params.bonusRate,
  });
  const xpDelta = pointsToXp(estimatedPoints.pointsEarned);
  const coinsDelta = estimatedPoints.coinsEarned;

  const nextBalance: MemberBalance = {
    xp: baseBalance.xp + xpDelta,
    coins: baseBalance.coins + coinsDelta,
  };

  queryClient.setQueryData<MemberBalance>(balanceKey, nextBalance);

  return {
    previousBalance,
    xpDelta,
    coinsDelta,
    estimatedPoints,
    nextBalance,
  };
}

export function rollbackMemberBalanceByDelta(
  queryClient: QueryClient,
  householdId: string,
  memberId: string,
  delta: MemberBalance,
  fallbackBalance?: MemberBalance,
): MemberBalance {
  return applyMemberBalanceDelta(
    queryClient,
    householdId,
    memberId,
    { xp: -delta.xp, coins: -delta.coins },
    fallbackBalance,
  );
}

// Completar tareas solo incrementa xp/coins; ante respuestas fuera de orden gana el saldo más alto.
export function pickLatestMemberBalance(
  current: MemberBalance | null,
  candidate: MemberBalance,
): MemberBalance {
  if (!current) {
    return candidate;
  }
  if (
    candidate.xp > current.xp ||
    (candidate.xp === current.xp && candidate.coins > current.coins)
  ) {
    return candidate;
  }
  return current;
}

export function reconcileMemberBalance(
  queryClient: QueryClient,
  householdId: string,
  member: Pick<Member, "id" | "xp" | "coins">,
): MemberBalance {
  const nextBalance: MemberBalance = {
    xp: member.xp,
    coins: member.coins,
  };
  queryClient.setQueryData<MemberBalance>(
    memberBalanceQueryKey(householdId, member.id),
    nextBalance,
  );
  return nextBalance;
}

export interface UseTasksOptions {
  apiUrl: string;
  accessToken: string;
  householdId: string;
  currentMember: Member | null;
  members?: ReadonlyArray<Member>;
  equippedCompanion?: CompanionSummary | null;
  companionAffinity?: CompanionAffinity | null;
  fetchImpl?: typeof fetch;
  onBalanceChange?: (memberId: string, balance: MemberBalance) => void;
}

export function useTasks({
  apiUrl,
  accessToken,
  householdId,
  currentMember,
  members = [],
  equippedCompanion,
  companionAffinity = null,
  fetchImpl = fetch,
  onBalanceChange,
}: UseTasksOptions) {
  const queryClient = useQueryClient();
  const [pendingTaskIds, setPendingTaskIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pendingItemIds, setPendingItemIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const inFlightCompletesRef = useRef(0);
  const latestConfirmedRef = useRef<{
    memberId: string;
    balance: MemberBalance;
  } | null>(null);

  const resolvedCompanion =
    equippedCompanion !== undefined
      ? equippedCompanion
      : (currentMember?.companion ?? null);
  const effectiveAffinity =
    resolvedCompanion?.affinityCategory ?? companionAffinity ?? null;
  const effectiveBonusRate = resolvedCompanion?.bonusRate;

  const memberId = currentMember?.id ?? null;
  const memberXp = currentMember?.xp ?? 0;
  const memberCoins = currentMember?.coins ?? 0;
  const scopeKey = `${householdId}:${memberId ?? ""}`;
  const previousScopeKeyRef = useRef(scopeKey);

  // Mantiene el caché de saldo alineado con currentMember cuando no hay completados en vuelo.
  useEffect(() => {
    if (previousScopeKeyRef.current !== scopeKey) {
      previousScopeKeyRef.current = scopeKey;
      inFlightCompletesRef.current = 0;
      latestConfirmedRef.current = null;
    }
    if (!memberId || inFlightCompletesRef.current > 0) {
      return;
    }
    queryClient.setQueryData<MemberBalance>(
      memberBalanceQueryKey(householdId, memberId),
      { xp: memberXp, coins: memberCoins },
    );
  }, [queryClient, householdId, memberId, memberXp, memberCoins, scopeKey]);

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey(householdId),
    queryFn: async ({ signal }) => {
      const response = await listTasks(
        apiUrl,
        accessToken,
        { status: "active" },
        fetchImpl,
        signal,
      );
      return response.tasks;
    },
    enabled: Boolean(householdId && accessToken),
  });

  const createTaskMutation = useMutation({
    mutationFn: (input: CreateTaskInput) =>
      createTask(apiUrl, accessToken, input, fetchImpl),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      const tempId = crypto.randomUUID();
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.add(tempId);
        return next;
      });
      return applyOptimisticCreateTask(queryClient, householdId, input, tempId);
    },
    onError: (_error, _input, context) => {
      if (context) {
        rollbackTasksCache(queryClient, householdId, context.previousTasks);
      }
    },
    onSuccess: (response, _input, context) => {
      if (context) {
        reconcileCreatedTask(
          queryClient,
          householdId,
          context.optimisticTask.id,
          response.task,
        );
      }
    },
    onSettled: (_data, _error, _input, context) => {
      if (context) {
        setPendingTaskIds((prev) => {
          if (!prev.has(context.optimisticTask.id)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(context.optimisticTask.id);
          return next;
        });
      }
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: ({
      taskId,
      input,
    }: {
      taskId: string;
      input: UpdateTaskInput;
    }) => updateTask(apiUrl, accessToken, taskId, input, fetchImpl),
    onMutate: async ({ taskId, input }) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      return applyOptimisticUpdateTask(queryClient, householdId, taskId, input);
    },
    onError: (_error, _variables, context) => {
      if (context) {
        rollbackTasksCache(queryClient, householdId, context.previousTasks);
      }
    },
    onSuccess: (response) => {
      reconcileTask(queryClient, householdId, response.task);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  const archiveTaskMutation = useMutation({
    mutationFn: (taskId: string) =>
      archiveTask(apiUrl, accessToken, taskId, fetchImpl),
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      return applyOptimisticArchiveTask(queryClient, householdId, taskId);
    },
    onError: (_error, _taskId, context) => {
      if (context) {
        rollbackTasksCache(queryClient, householdId, context.previousTasks);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  const completeTaskMutation = useMutation({
    mutationFn: (task: Task) =>
      completeTask(apiUrl, accessToken, task.id, fetchImpl),
    onMutate: async (task) => {
      if (!currentMember) {
        return undefined;
      }

      const isFirstInFlight = inFlightCompletesRef.current === 0;
      inFlightCompletesRef.current += 1;

      const fallbackBalance: MemberBalance = {
        xp: currentMember.xp,
        coins: currentMember.coins,
      };
      const snapshot = applyOptimisticCompleteTask(queryClient, {
        householdId,
        memberId: currentMember.id,
        task,
        companionAffinity: effectiveAffinity,
        bonusRate: effectiveBonusRate,
        fallbackBalance,
        preferFallbackBalance: isFirstInFlight,
      });
      onBalanceChange?.(currentMember.id, snapshot.nextBalance);

      return {
        memberId: currentMember.id,
        xpDelta: snapshot.xpDelta,
        coinsDelta: snapshot.coinsDelta,
        fallbackBalance,
      };
    },
    onError: (_error, _task, context) => {
      if (!context) {
        return;
      }
      const rolledBack = rollbackMemberBalanceByDelta(
        queryClient,
        householdId,
        context.memberId,
        { xp: context.xpDelta, coins: context.coinsDelta },
        context.fallbackBalance,
      );
      onBalanceChange?.(context.memberId, rolledBack);
    },
    onSuccess: (response, _task, context) => {
      const serverBalance: MemberBalance = {
        xp: response.member.xp,
        coins: response.member.coins,
      };
      const currentLatest =
        latestConfirmedRef.current?.memberId === response.member.id
          ? latestConfirmedRef.current.balance
          : null;
      latestConfirmedRef.current = {
        memberId: response.member.id,
        balance: pickLatestMemberBalance(currentLatest, serverBalance),
      };

      // Si siguen otros completados en vuelo, solo ajustamos la diferencia real vs estimada (p. ej. bono +20%).
      if (context && inFlightCompletesRef.current > 1) {
        const xpDiff =
          pointsToXp(response.points.pointsEarned) - context.xpDelta;
        const coinsDiff = response.points.coinsEarned - context.coinsDelta;
        if (xpDiff !== 0 || coinsDiff !== 0) {
          const adjusted = applyMemberBalanceDelta(
            queryClient,
            householdId,
            context.memberId,
            { xp: xpDiff, coins: coinsDiff },
            context.fallbackBalance,
          );
          onBalanceChange?.(context.memberId, adjusted);
        }
      }
    },
    onSettled: (_data, _error, _task, context) => {
      if (!context) {
        return;
      }
      inFlightCompletesRef.current = Math.max(
        0,
        inFlightCompletesRef.current - 1,
      );

      if (inFlightCompletesRef.current === 0) {
        const latestConfirmed = latestConfirmedRef.current;
        latestConfirmedRef.current = null;
        if (latestConfirmed?.memberId === context.memberId) {
          const reconciled = reconcileMemberBalance(queryClient, householdId, {
            id: latestConfirmed.memberId,
            xp: latestConfirmed.balance.xp,
            coins: latestConfirmed.balance.coins,
          });
          onBalanceChange?.(latestConfirmed.memberId, reconciled);
        }
      }
    },
  });

  const addTaskItemMutation = useMutation({
    mutationFn: ({
      taskId,
      input,
    }: {
      taskId: string;
      input: CreateTaskItemInput;
    }) => addTaskItem(apiUrl, accessToken, taskId, input, fetchImpl),
    onMutate: async ({ taskId, input }) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      const tempItemId = crypto.randomUUID();
      setPendingItemIds((prev) => {
        const next = new Set(prev);
        next.add(tempItemId);
        return next;
      });
      return applyOptimisticAddTaskItem(
        queryClient,
        householdId,
        taskId,
        input,
        tempItemId,
      );
    },
    onError: (_error, _variables, context) => {
      if (context) {
        rollbackTasksCache(queryClient, householdId, context.previousTasks);
      }
    },
    onSuccess: (response) => {
      reconcileTask(queryClient, householdId, response.task);
    },
    onSettled: (_data, _error, _variables, context) => {
      if (context) {
        setPendingItemIds((prev) => {
          if (!prev.has(context.optimisticItem.id)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(context.optimisticItem.id);
          return next;
        });
      }
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  const toggleTaskItemMutation = useMutation({
    mutationFn: ({
      taskId,
      itemId,
      completed,
    }: {
      taskId: string;
      itemId: string;
      completed: boolean;
    }) =>
      toggleTaskItem(
        apiUrl,
        accessToken,
        taskId,
        itemId,
        { completed },
        fetchImpl,
      ),
    onMutate: async ({ taskId, itemId, completed }) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      return applyOptimisticToggleTaskItem(
        queryClient,
        householdId,
        taskId,
        itemId,
        completed,
        currentMember?.id ?? null,
      );
    },
    onError: (_error, _variables, context) => {
      if (context) {
        rollbackTasksCache(queryClient, householdId, context.previousTasks);
      }
    },
    onSuccess: (response) => {
      reconcileTask(queryClient, householdId, response.task);

      const serverBalance: MemberBalance = {
        xp: response.member.xp,
        coins: response.member.coins,
      };
      const currentLatest =
        latestConfirmedRef.current?.memberId === response.member.id
          ? latestConfirmedRef.current.balance
          : null;
      const pickedLatest = pickLatestMemberBalance(
        currentLatest,
        serverBalance,
      );

      // Si hay completados de tareas simples en vuelo, evita sobrescribir el saldo optimista con una respuesta anterior.
      if (inFlightCompletesRef.current > 0) {
        latestConfirmedRef.current = {
          memberId: response.member.id,
          balance: pickedLatest,
        };
        const actorBonus = response.progress.isCompleted
          ? (response.progress.payouts.find(
              (p) => p.memberId === response.member.id,
            )?.bonusPoints ?? 0)
          : 0;
        const deltaPoints = (response.points?.pointsEarned ?? 0) + actorBonus;
        if (deltaPoints > 0) {
          const adjusted = applyMemberBalanceDelta(
            queryClient,
            householdId,
            response.member.id,
            { xp: pointsToXp(deltaPoints), coins: deltaPoints },
            serverBalance,
          );
          onBalanceChange?.(response.member.id, adjusted);
        }
      } else {
        const reconciledActor = reconcileMemberBalance(
          queryClient,
          householdId,
          {
            id: response.member.id,
            xp: pickedLatest.xp,
            coins: pickedLatest.coins,
          },
        );
        onBalanceChange?.(response.member.id, reconciledActor);
      }

      if (response.progress.isCompleted) {
        for (const payout of response.progress.payouts) {
          if (
            payout.memberId === response.member.id ||
            payout.bonusPoints <= 0
          ) {
            continue;
          }
          const contributor = members.find((m) => m.id === payout.memberId);
          // Prioriza el saldo fresco de `members` para evitar arrastrar un caché obsoleto de otro contribuidor.
          const updatedContributor = contributor
            ? reconcileMemberBalance(queryClient, householdId, {
                id: payout.memberId,
                xp: contributor.xp + pointsToXp(payout.bonusPoints),
                coins: contributor.coins + payout.bonusPoints,
              })
            : applyMemberBalanceDelta(
                queryClient,
                householdId,
                payout.memberId,
                {
                  xp: pointsToXp(payout.bonusPoints),
                  coins: payout.bonusPoints,
                },
              );
          onBalanceChange?.(payout.memberId, updatedContributor);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  return {
    tasksQuery,
    pendingTaskIds,
    pendingItemIds,
    createTaskMutation,
    updateTaskMutation,
    archiveTaskMutation,
    completeTaskMutation,
    addTaskItemMutation,
    toggleTaskItemMutation,
  };
}
