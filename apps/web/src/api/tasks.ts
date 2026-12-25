import {
  type CompleteTaskResponse,
  type CreateTaskInput,
  completeTaskResponseSchema,
  createTaskInputSchema,
  type ListTasksQuery,
  listTasksQuerySchema,
  type TaskListResponse,
  type TaskResponse,
  taskListResponseSchema,
  taskResponseSchema,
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

  const init: RequestInit = {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  };
  if (signal) {
    init.signal = signal;
  }

  const response = await fetchImpl(
    buildUrl(baseUrl, `/tasks?${params.toString()}`),
    init,
  );

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return taskListResponseSchema.parse(data);
}

export async function createTask(
  baseUrl: string,
  token: string,
  input: CreateTaskInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  const payload = createTaskInputSchema.parse(input);
  const response = await fetchImpl(buildUrl(baseUrl, "/tasks"), {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return taskResponseSchema.parse(data);
}

export async function updateTask(
  baseUrl: string,
  token: string,
  taskId: string,
  input: UpdateTaskInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  const payload = updateTaskInputSchema.parse(input);
  const response = await fetchImpl(buildUrl(baseUrl, `/tasks/${taskId}`), {
    method: "PATCH",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return taskResponseSchema.parse(data);
}

export async function archiveTask(
  baseUrl: string,
  token: string,
  taskId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TaskResponse> {
  const response = await fetchImpl(buildUrl(baseUrl, `/tasks/${taskId}`), {
    method: "DELETE",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return taskResponseSchema.parse(data);
}

export async function completeTask(
  baseUrl: string,
  token: string,
  taskId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CompleteTaskResponse> {
  const response = await fetchImpl(
    buildUrl(baseUrl, `/tasks/${taskId}/complete`),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return completeTaskResponseSchema.parse(data);
}
