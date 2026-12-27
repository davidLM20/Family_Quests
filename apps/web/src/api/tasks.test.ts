import { describe, expect, it, vi } from "vitest";
import {
  addTaskItem,
  archiveTask,
  completeTask,
  createTask,
  listTasks,
  toggleTaskItem,
  updateTask,
} from "./tasks.js";

const BASE_URL = "http://localhost:3001/";
const TOKEN = "jwt-test-token";
const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const TASK_ID = "22222222-2222-4222-8222-222222222222";
const LOG_ID = "33333333-3333-4333-8333-333333333333";
const MEMBER_ID = "44444444-4444-4444-8444-444444444444";
const USER_ID = "55555555-5555-4555-8555-555555555555";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const VALID_TASK = {
  id: TASK_ID,
  householdId: HOUSEHOLD_ID,
  title: "Lavar platos",
  category: "Cocina" as const,
  type: "simple" as const,
  basePoints: 15,
  status: "active" as const,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const VALID_COMPLETE_RESPONSE = {
  task: VALID_TASK,
  taskLog: {
    id: LOG_ID,
    taskId: TASK_ID,
    memberId: MEMBER_ID,
    pointsEarned: 18,
    coinsEarned: 18,
    completedAt: TIMESTAMP,
  },
  points: {
    basePoints: 15,
    appliedBonusRate: 0.2,
    bonusApplied: true,
    bonusPoints: 3,
    pointsEarned: 18,
    coinsEarned: 18,
  },
  member: {
    id: MEMBER_ID,
    householdId: HOUSEHOLD_ID,
    userId: USER_ID,
    displayName: "Ana",
    companionId: null,
    companionChangedAt: null,
    xp: 18,
    coins: 18,
  },
};

describe("tasks API client", () => {
  it("listTasks envía Bearer token y query params y valida respuesta con Zod", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ tasks: [VALID_TASK] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await listTasks(
      BASE_URL,
      TOKEN,
      { category: "Cocina" },
      mockFetch,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/tasks?status=active&category=Cocina",
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
      },
    );
    expect(result).toEqual({ tasks: [VALID_TASK] });
  });

  it("createTask, updateTask, archiveTask y completeTask usan método HTTP y Bearer correctos", async () => {
    const createFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ task: VALID_TASK }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const created = await createTask(
      BASE_URL,
      TOKEN,
      { title: "Lavar platos", category: "Cocina", basePoints: 15 },
      createFetch,
    );
    expect(createFetch).toHaveBeenCalledWith("http://localhost:3001/tasks", {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 15,
        type: "simple",
      }),
    });
    expect(created.task).toEqual(VALID_TASK);

    const updatedTask = { ...VALID_TASK, title: "Lavar ollas", basePoints: 20 };
    const patchFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ task: updatedTask }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const updated = await updateTask(
      BASE_URL,
      TOKEN,
      TASK_ID,
      { title: "Lavar ollas", basePoints: 20 },
      patchFetch,
    );
    expect(patchFetch).toHaveBeenCalledWith(
      `http://localhost:3001/tasks/${TASK_ID}`,
      {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: "Lavar ollas", basePoints: 20 }),
      },
    );
    expect(updated.task.title).toBe("Lavar ollas");

    const archivedTask = { ...VALID_TASK, status: "archived" as const };
    const deleteFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ task: archivedTask }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const archived = await archiveTask(BASE_URL, TOKEN, TASK_ID, deleteFetch);
    expect(deleteFetch).toHaveBeenCalledWith(
      `http://localhost:3001/tasks/${TASK_ID}`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
      },
    );
    expect(archived.task.status).toBe("archived");

    const completeFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_COMPLETE_RESPONSE), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const completed = await completeTask(
      BASE_URL,
      TOKEN,
      TASK_ID,
      completeFetch,
    );
    expect(completeFetch).toHaveBeenCalledWith(
      `http://localhost:3001/tasks/${TASK_ID}/complete`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
      },
    );
    expect(completed).toEqual(VALID_COMPLETE_RESPONSE);
  });

  it("propaga errores HTTP y falla si la respuesta JSON no cumple el esquema Zod", async () => {
    const errorFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: "Task not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      archiveTask(BASE_URL, TOKEN, TASK_ID, errorFetch),
    ).rejects.toThrow("Task not found");

    const invalidJsonFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ tasks: [{ id: "bad-id" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      listTasks(BASE_URL, TOKEN, {}, invalidJsonFetch),
    ).rejects.toThrow();
  });

  it("createTask (compound + items), addTaskItem y toggleTaskItem validan contratos Zod", async () => {
    const itemId = "66666666-6666-4666-8666-666666666666";
    const item = {
      id: itemId,
      taskId: TASK_ID,
      label: "Leche",
      completedBy: null,
      completedAt: null,
      createdAt: TIMESTAMP,
    };
    const compoundTask = {
      ...VALID_TASK,
      title: "Hacer mercado",
      category: "Compras" as const,
      type: "compound" as const,
      basePoints: 40,
      items: [item],
    };

    const createFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ task: compoundTask }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const created = await createTask(
      BASE_URL,
      TOKEN,
      {
        title: "Hacer mercado",
        category: "Compras",
        basePoints: 40,
        type: "compound",
        items: [{ label: "  Leche  " }],
      },
      createFetch,
    );
    expect(createFetch).toHaveBeenCalledWith("http://localhost:3001/tasks", {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Hacer mercado",
        category: "Compras",
        basePoints: 40,
        type: "compound",
        items: [{ label: "Leche" }],
      }),
    });
    expect(created.task.items).toEqual([item]);

    const addPayload = {
      task: compoundTask,
      item,
      progress: {
        totalItems: 1,
        completedItems: 0,
        percentage: 0,
        isCompleted: false,
        itemBasePoints: 40,
        contributorIds: [],
        closureBonusTotal: 0,
        bonusPerContributor: 0,
        payouts: [],
      },
    };
    const addFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(addPayload), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const added = await addTaskItem(
      BASE_URL,
      TOKEN,
      TASK_ID,
      { label: "  Leche " },
      addFetch,
    );
    expect(addFetch).toHaveBeenCalledWith(
      `http://localhost:3001/tasks/${TASK_ID}/items`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ label: "Leche" }),
      },
    );
    expect(added).toEqual(addPayload);

    const checkedItem = {
      ...item,
      completedBy: MEMBER_ID,
      completedAt: TIMESTAMP,
    };
    const togglePayload = {
      task: {
        ...compoundTask,
        status: "completed" as const,
        items: [checkedItem],
      },
      item: checkedItem,
      progress: {
        totalItems: 1,
        completedItems: 1,
        percentage: 100,
        isCompleted: true,
        itemBasePoints: 40,
        contributorIds: [MEMBER_ID],
        closureBonusTotal: 10,
        bonusPerContributor: 10,
        payouts: [{ memberId: MEMBER_ID, bonusPoints: 10 }],
      },
      points: {
        basePoints: 40,
        appliedBonusRate: 0,
        bonusApplied: false,
        bonusPoints: 0,
        pointsEarned: 40,
        coinsEarned: 40,
      },
      member: {
        ...VALID_COMPLETE_RESPONSE.member,
        xp: 50,
        coins: 50,
      },
    };
    const toggleFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(togglePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const toggled = await toggleTaskItem(
      BASE_URL,
      TOKEN,
      TASK_ID,
      itemId,
      { completed: true },
      toggleFetch,
    );
    expect(toggleFetch).toHaveBeenCalledWith(
      `http://localhost:3001/tasks/${TASK_ID}/items/${itemId}`,
      {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ completed: true }),
      },
    );
    expect(toggled).toEqual(togglePayload);
  });
});
