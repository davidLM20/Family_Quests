import {
  type CompanionAffinity,
  type CreateTaskInput,
  calculateTaskPoints,
  createTaskInputSchema,
  type Member,
  pointsToXp,
  type Task,
  type TaskPointsResult,
  type UpdateTaskInput,
} from "@family-quests/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  archiveTask,
  completeTask,
  createTask,
  listTasks,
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

export function reconcileUpdatedTask(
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

export function applyOptimisticCompleteTask(
  queryClient: QueryClient,
  params: {
    householdId: string;
    memberId: string;
    task: Task;
    companionAffinity?: CompanionAffinity | null;
    bonusRate?: number;
    fallbackBalance?: MemberBalance;
  },
): {
  previousBalance: MemberBalance | undefined;
  estimatedPoints: TaskPointsResult;
  nextBalance: MemberBalance;
} {
  const balanceKey = memberBalanceQueryKey(params.householdId, params.memberId);
  const previousBalance = queryClient.getQueryData<MemberBalance>(balanceKey);
  const baseBalance = previousBalance ??
    params.fallbackBalance ?? { xp: 0, coins: 0 };

  const estimatedPoints = calculateTaskPoints({
    basePoints: params.task.basePoints,
    taskCategory: params.task.category,
    companionAffinity: params.companionAffinity,
    bonusRate: params.bonusRate,
  });
  const xpDelta = pointsToXp(estimatedPoints.pointsEarned);

  const nextBalance: MemberBalance = {
    xp: baseBalance.xp + xpDelta,
    coins: baseBalance.coins + estimatedPoints.coinsEarned,
  };

  queryClient.setQueryData<MemberBalance>(balanceKey, nextBalance);

  return { previousBalance, estimatedPoints, nextBalance };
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

export function rollbackMemberBalance(
  queryClient: QueryClient,
  householdId: string,
  memberId: string,
  previousBalance: MemberBalance | undefined,
): void {
  queryClient.setQueryData(
    memberBalanceQueryKey(householdId, memberId),
    previousBalance,
  );
}

export interface UseTasksOptions {
  apiUrl: string;
  accessToken: string;
  householdId: string;
  currentMember: Member | null;
  companionAffinity?: CompanionAffinity | null;
  onBalanceChange?: (memberId: string, balance: MemberBalance) => void;
}

export function useTasks({
  apiUrl,
  accessToken,
  householdId,
  currentMember,
  companionAffinity = null,
  onBalanceChange,
}: UseTasksOptions) {
  const queryClient = useQueryClient();

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey(householdId),
    queryFn: async ({ signal }) => {
      const response = await listTasks(
        apiUrl,
        accessToken,
        { status: "active" },
        fetch,
        signal,
      );
      return response.tasks;
    },
    enabled: Boolean(householdId && accessToken),
  });

  const createTaskMutation = useMutation({
    mutationFn: (input: CreateTaskInput) =>
      createTask(apiUrl, accessToken, input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: tasksQueryKey(householdId),
      });
      return applyOptimisticCreateTask(queryClient, householdId, input);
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
    onSettled: () => {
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
    }) => updateTask(apiUrl, accessToken, taskId, input),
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
      reconcileUpdatedTask(queryClient, householdId, response.task);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: tasksQueryKey(householdId),
      });
    },
  });

  const archiveTaskMutation = useMutation({
    mutationFn: (taskId: string) => archiveTask(apiUrl, accessToken, taskId),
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
    mutationFn: (task: Task) => completeTask(apiUrl, accessToken, task.id),
    onMutate: async (task) => {
      if (!currentMember) {
        return undefined;
      }

      const fallbackBalance: MemberBalance = {
        xp: currentMember.xp,
        coins: currentMember.coins,
      };
      const snapshot = applyOptimisticCompleteTask(queryClient, {
        householdId,
        memberId: currentMember.id,
        task,
        companionAffinity,
        fallbackBalance,
      });
      onBalanceChange?.(currentMember.id, snapshot.nextBalance);
      return {
        memberId: currentMember.id,
        previousBalance: snapshot.previousBalance,
        fallbackBalance,
      };
    },
    onError: (_error, _task, context) => {
      if (!context) {
        return;
      }
      rollbackMemberBalance(
        queryClient,
        householdId,
        context.memberId,
        context.previousBalance,
      );
      onBalanceChange?.(
        context.memberId,
        context.previousBalance ?? context.fallbackBalance,
      );
    },
    onSuccess: (response) => {
      const reconciled = reconcileMemberBalance(
        queryClient,
        householdId,
        response.member,
      );
      onBalanceChange?.(response.member.id, reconciled);
    },
  });

  return {
    tasksQuery,
    createTaskMutation,
    updateTaskMutation,
    archiveTaskMutation,
    completeTaskMutation,
  };
}
