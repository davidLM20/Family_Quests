import {
  type AddTaskItemResponse,
  addTaskItemResponseSchema,
  type CompleteTaskResponse,
  type CreateTaskInput,
  type CreateTaskItemInput,
  completeTaskResponseSchema,
  createTaskInputSchema,
  createTaskItemInputSchema,
  type ListTasksQuery,
  listTasksQuerySchema,
  type TaskListResponse,
  type TaskResponse,
  type ToggleTaskItemInput,
  type ToggleTaskItemResponse,
  taskListResponseSchema,
  taskResponseSchema,
  toggleTaskItemInputSchema,
  toggleTaskItemResponseSchema,
  type UpdateTaskInput,
  updateTaskInputSchema,
} from "@family-quests/shared";

function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // Fallback to HTTP status message
  }
  return `Request failed with status ${response.status}`;
}

interface RequestJsonOptions<T> {
  baseUrl: string;
  path: string;
  token: string;
  method?: "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  fetchImpl: typeof fetch;
  schema: { parse: (input: unknown) => T };
}

async function requestJson<T>({
  baseUrl,
  path,
  token,
  method,
  body,
  signal,
  fetchImpl,
  schema,
}: RequestJsonOptions<T>): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const init: RequestInit = { headers };
  if (method) {
    init.method = method;
  }
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  if (signal) {
    init.signal = signal;
  }

  const response = await fetchImpl(buildUrl(baseUrl, path), init);

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return schema.parse(data);
}

export async function listTasks(
  baseUrl: string,
  token: string,
  query: Partial<ListTasksQuery> = {},
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<TaskListResponse> {
  const parsedQuery = listTasksQuerySchema.parse(query);
  const params = new URLSearchParams({ status: parsedQuery.status });
  if (parsedQuery.category) {
    params.set("category", parsedQuery.category);
  }

  return requestJson({
    baseUrl,
    path: `/tasks?${params.toString()}`,
    token,
    signal,
    fetchImpl,
    schema: taskListResponseSchema,
  });
}

export async function createTask(
  baseUrl: string,
  token: string,
  input: CreateTaskInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  const payload = createTaskInputSchema.parse(input);
  return requestJson({
    baseUrl,
    path: "/tasks",
    token,
    method: "POST",
    body: payload,
    fetchImpl,
    schema: taskResponseSchema,
  });
}

export async function updateTask(
  baseUrl: string,
  token: string,
  taskId: string,
  input: UpdateTaskInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  const payload = updateTaskInputSchema.parse(input);
  return requestJson({
    baseUrl,
    path: `/tasks/${encodeURIComponent(taskId)}`,
    token,
    method: "PATCH",
    body: payload,
    fetchImpl,
    schema: taskResponseSchema,
  });
}

export async function archiveTask(
  baseUrl: string,
  token: string,
  taskId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  return requestJson({
    baseUrl,
    path: `/tasks/${encodeURIComponent(taskId)}`,
    token,
    method: "DELETE",
    fetchImpl,
    schema: taskResponseSchema,
  });
}

export async function completeTask(
  baseUrl: string,
  token: string,
  taskId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CompleteTaskResponse> {
  return requestJson({
    baseUrl,
    path: `/tasks/${encodeURIComponent(taskId)}/complete`,
    token,
    method: "POST",
    fetchImpl,
    schema: completeTaskResponseSchema,
  });
}

export async function addTaskItem(
  baseUrl: string,
  token: string,
  taskId: string,
  input: CreateTaskItemInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AddTaskItemResponse> {
  const payload = createTaskItemInputSchema.parse(input);
  return requestJson({
    baseUrl,
    path: `/tasks/${encodeURIComponent(taskId)}/items`,
    token,
    method: "POST",
    body: payload,
    fetchImpl,
    schema: addTaskItemResponseSchema,
  });
}

export async function toggleTaskItem(
  baseUrl: string,
  token: string,
  taskId: string,
  itemId: string,
  input: ToggleTaskItemInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ToggleTaskItemResponse> {
  const payload = toggleTaskItemInputSchema.parse(input);
  return requestJson({
    baseUrl,
    path: `/tasks/${encodeURIComponent(taskId)}/items/${encodeURIComponent(itemId)}`,
    token,
    method: "PATCH",
    body: payload,
    fetchImpl,
    schema: toggleTaskItemResponseSchema,
  });
}
