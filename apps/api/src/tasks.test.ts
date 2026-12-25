import {
  completeTaskResponseSchema,
  taskListResponseSchema,
  taskResponseSchema,
} from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { AuthVerifier } from "./middleware/auth.js";
import { createInMemoryHouseholdRepository } from "./repositories/household.js";
import { createInMemoryTaskRepository } from "./repositories/task.js";

const HOUSEHOLD_A_ID = "11111111-1111-4111-8111-111111111111";
const HOUSEHOLD_B_ID = "22222222-2222-4222-8222-222222222222";

const USER_A1_ID = "33333333-3333-4333-8333-333333333331";
const USER_A2_ID = "33333333-3333-4333-8333-333333333332";
const USER_B1_ID = "33333333-3333-4333-8333-333333333333";
const USER_NO_HOUSEHOLD_ID = "33333333-3333-4333-8333-333333333334";

const MEMBER_A1_ID = "44444444-4444-4444-8444-444444444441";
const MEMBER_A2_ID = "44444444-4444-4444-8444-444444444442";
const MEMBER_B1_ID = "44444444-4444-4444-8444-444444444443";

const COMPANION_COCINA_ID = "55555555-5555-4555-8555-555555555551";
const UNKNOWN_TASK_ID = "99999999-9999-4999-8999-999999999999";

const TOKEN_MAP: Record<string, string> = {
  "token-a1": USER_A1_ID,
  "token-a2": USER_A2_ID,
  "token-b1": USER_B1_ID,
  "token-orphan": USER_NO_HOUSEHOLD_ID,
};

function createTestContext() {
  const authVerifier: AuthVerifier = async (token) => {
    const userId = TOKEN_MAP[token];
    return userId ? { userId } : null;
  };
  const householdRepo = createInMemoryHouseholdRepository();
  const taskRepo = createInMemoryTaskRepository();

  taskRepo.seedCompanion({
    id: COMPANION_COCINA_ID,
    slug: "chef-fox",
    name: "Zorro Chef",
    affinityCategory: "Cocina",
    bonusRate: 0.2,
  });

  taskRepo.seedMember({
    id: MEMBER_A1_ID,
    householdId: HOUSEHOLD_A_ID,
    userId: USER_A1_ID,
    displayName: "Ana",
    companionId: null,
    companionChangedAt: null,
    xp: 0,
    coins: 0,
  });

  taskRepo.seedMember({
    id: MEMBER_A2_ID,
    householdId: HOUSEHOLD_A_ID,
    userId: USER_A2_ID,
    displayName: "Carlos",
    companionId: COMPANION_COCINA_ID,
    companionChangedAt: "2026-01-10T10:00:00.000Z",
    xp: 10,
    coins: 5,
  });

  taskRepo.seedMember({
    id: MEMBER_B1_ID,
    householdId: HOUSEHOLD_B_ID,
    userId: USER_B1_ID,
    displayName: "Lucía",
    companionId: null,
    companionChangedAt: null,
    xp: 0,
    coins: 0,
  });

  const testApp = createApp({ authVerifier, householdRepo, taskRepo });
  return { testApp, taskRepo };
}

describe("Tasks API (/tasks/*)", () => {
  it("devuelve 401 sin token o con token inválido en todos los endpoints /tasks", async () => {
    const { testApp } = createTestContext();

    const requests = [
      testApp.request("/tasks"),
      testApp.request("/tasks", {
        headers: { Authorization: "Bearer bad-token" },
      }),
      testApp.request("/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Lavar platos",
          category: "Cocina",
          basePoints: 10,
        }),
      }),
      testApp.request(`/tasks/${UNKNOWN_TASK_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: "Bearer bad-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: "Otro título" }),
      }),
      testApp.request(`/tasks/${UNKNOWN_TASK_ID}`, {
        method: "DELETE",
      }),
      testApp.request(`/tasks/${UNKNOWN_TASK_ID}/complete`, {
        method: "POST",
        headers: { Authorization: "Bearer bad-token" },
      }),
    ];

    const responses = await Promise.all(requests);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it("devuelve 403 en todos los endpoints /tasks si el usuario autenticado no pertenece a un hogar", async () => {
    const { testApp } = createTestContext();
    const authHeaders = {
      Authorization: "Bearer token-orphan",
      "Content-Type": "application/json",
    };

    const listRes = await testApp.request("/tasks", {
      headers: { Authorization: "Bearer token-orphan" },
    });
    const createRes = await testApp.request("/tasks", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 10,
      }),
    });
    const patchRes = await testApp.request(`/tasks/${UNKNOWN_TASK_ID}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ title: "Nuevo" }),
    });
    const deleteRes = await testApp.request(`/tasks/${UNKNOWN_TASK_ID}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-orphan" },
    });
    const completeRes = await testApp.request(
      `/tasks/${UNKNOWN_TASK_ID}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-orphan" },
      },
    );

    expect(listRes.status).toBe(403);
    expect(createRes.status).toBe(403);
    expect(patchRes.status).toBe(403);
    expect(deleteRes.status).toBe(403);
    expect(completeRes.status).toBe(403);
  });

  it("ejecuta CRUD completo dentro del mismo hogar con filtros de category y status", async () => {
    const { testApp } = createTestContext();

    const createKitchenRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 15,
      }),
    });
    expect(createKitchenRes.status).toBe(201);
    const { task: kitchenTask } = taskResponseSchema.parse(
      await createKitchenRes.json(),
    );
    expect(kitchenTask.householdId).toBe(HOUSEHOLD_A_ID);
    expect(kitchenTask.type).toBe("simple");
    expect(kitchenTask.status).toBe("active");

    const createCleanRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a2",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Barrer sala",
        category: "Limpieza",
        basePoints: 20,
      }),
    });
    expect(createCleanRes.status).toBe(201);
    const { task: cleanTask } = taskResponseSchema.parse(
      await createCleanRes.json(),
    );

    const listAllRes = await testApp.request("/tasks", {
      headers: { Authorization: "Bearer token-a2" },
    });
    expect(listAllRes.status).toBe(200);
    const allActive = taskListResponseSchema.parse(await listAllRes.json());
    expect(allActive.tasks).toHaveLength(2);

    const listKitchenRes = await testApp.request("/tasks?category=Cocina", {
      headers: { Authorization: "Bearer token-a1" },
    });
    expect(listKitchenRes.status).toBe(200);
    const kitchenOnly = taskListResponseSchema.parse(
      await listKitchenRes.json(),
    );
    expect(kitchenOnly.tasks.map((t) => t.id)).toEqual([kitchenTask.id]);

    const patchRes = await testApp.request(`/tasks/${kitchenTask.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-a2",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Lavar y secar platos",
        basePoints: 25,
      }),
    });
    expect(patchRes.status).toBe(200);
    const { task: updatedTask } = taskResponseSchema.parse(
      await patchRes.json(),
    );
    expect(updatedTask.title).toBe("Lavar y secar platos");
    expect(updatedTask.basePoints).toBe(25);

    const archiveRes = await testApp.request(`/tasks/${cleanTask.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-a1" },
    });
    expect(archiveRes.status).toBe(200);
    const { task: archivedTask } = taskResponseSchema.parse(
      await archiveRes.json(),
    );
    expect(archivedTask.status).toBe("archived");

    const activeAfterArchiveRes = await testApp.request("/tasks", {
      headers: { Authorization: "Bearer token-a1" },
    });
    const activeAfterArchive = taskListResponseSchema.parse(
      await activeAfterArchiveRes.json(),
    );
    expect(activeAfterArchive.tasks.map((t) => t.id)).toEqual([kitchenTask.id]);

    const archivedListRes = await testApp.request("/tasks?status=archived", {
      headers: { Authorization: "Bearer token-a1" },
    });
    const archivedList = taskListResponseSchema.parse(
      await archivedListRes.json(),
    );
    expect(archivedList.tasks.map((t) => t.id)).toEqual([cleanTask.id]);
  });

  it("completa tareas aplicando afinidad del compañero (+20% o 0%) y acumula xp y coins", async () => {
    const { testApp } = createTestContext();

    const createTask = async (
      title: string,
      category: "Cocina" | "Limpieza" | "Otros",
      basePoints: number,
    ) => {
      const res = await testApp.request("/tasks", {
        method: "POST",
        headers: {
          Authorization: "Bearer token-a1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title, category, basePoints }),
      });
      return taskResponseSchema.parse(await res.json()).task;
    };

    const cocinaTask = await createTask("Cocinar cena", "Cocina", 15);
    const limpiezaTask = await createTask("Limpiar mesa", "Limpieza", 15);
    const otrosTask = await createTask("Regar plantas", "Otros", 10);

    // Usuario A1 sin compañero -> 0% bono
    const noCompanionRes = await testApp.request(
      `/tasks/${cocinaTask.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a1" },
      },
    );
    expect(noCompanionRes.status).toBe(201);
    const noCompanionBody = completeTaskResponseSchema.parse(
      await noCompanionRes.json(),
    );
    expect(noCompanionBody.points).toEqual({
      basePoints: 15,
      appliedBonusRate: 0,
      bonusApplied: false,
      bonusPoints: 0,
      pointsEarned: 15,
      coinsEarned: 15,
    });
    expect(noCompanionBody.taskLog.taskId).toBe(cocinaTask.id);
    expect(noCompanionBody.taskLog.memberId).toBe(MEMBER_A1_ID);
    expect(noCompanionBody.taskLog.pointsEarned).toBe(15);
    expect(noCompanionBody.taskLog.coinsEarned).toBe(15);
    expect(noCompanionBody.member.xp).toBe(15);
    expect(noCompanionBody.member.coins).toBe(15);
    expect(noCompanionBody.member.companion).toBeNull();
    expect(noCompanionBody.task.status).toBe("active");

    const expectedCompanion = {
      id: COMPANION_COCINA_ID,
      slug: "chef-fox",
      name: "Zorro Chef",
      affinityCategory: "Cocina",
      bonusRate: 0.2,
    };

    // Usuario A2 con compañero Cocina -> +20% bono sobre Cocina (15 * 1.2 = 18)
    const matchingRes = await testApp.request(
      `/tasks/${cocinaTask.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a2" },
      },
    );
    expect(matchingRes.status).toBe(201);
    const matchingBody = completeTaskResponseSchema.parse(
      await matchingRes.json(),
    );
    expect(matchingBody.points).toEqual({
      basePoints: 15,
      appliedBonusRate: 0.2,
      bonusApplied: true,
      bonusPoints: 3,
      pointsEarned: 18,
      coinsEarned: 18,
    });
    expect(matchingBody.member.xp).toBe(28); // 10 inicial + 18
    expect(matchingBody.member.coins).toBe(23); // 5 inicial + 18
    expect(matchingBody.member.companion).toEqual(expectedCompanion);

    // Usuario A2 con compañero Cocina -> 0% bono sobre Limpieza
    const mismatchRes = await testApp.request(
      `/tasks/${limpiezaTask.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a2" },
      },
    );
    expect(mismatchRes.status).toBe(201);
    const mismatchBody = completeTaskResponseSchema.parse(
      await mismatchRes.json(),
    );
    expect(mismatchBody.points.bonusApplied).toBe(false);
    expect(mismatchBody.points.pointsEarned).toBe(15);
    expect(mismatchBody.member.xp).toBe(43); // 28 + 15
    expect(mismatchBody.member.coins).toBe(38); // 23 + 15
    expect(mismatchBody.member.companion).toEqual(expectedCompanion);

    // Usuario A2 con compañero Cocina -> 0% bono sobre Otros
    const otrosRes = await testApp.request(`/tasks/${otrosTask.id}/complete`, {
      method: "POST",
      headers: { Authorization: "Bearer token-a2" },
    });
    expect(otrosRes.status).toBe(201);
    const otrosBody = completeTaskResponseSchema.parse(await otrosRes.json());
    expect(otrosBody.points.bonusApplied).toBe(false);
    expect(otrosBody.points.pointsEarned).toBe(10);
    expect(otrosBody.member.xp).toBe(53); // 43 + 10
    expect(otrosBody.member.coins).toBe(48); // 38 + 10
    expect(otrosBody.member.companion).toEqual(expectedCompanion);
  });

  it("devuelve 409 al completar tarea archivada o compound y 400 en UUID o payload inválido", async () => {
    const { testApp } = createTestContext();

    const invalidQueryRes = await testApp.request("/tasks?status=unknown", {
      headers: { Authorization: "Bearer token-a1" },
    });
    expect(invalidQueryRes.status).toBe(400);

    const invalidCreateRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "", category: "Cocina", basePoints: 0 }),
    });
    expect(invalidCreateRes.status).toBe(400);

    const invalidUuidPatch = await testApp.request("/tasks/not-a-uuid", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Hola" }),
    });
    expect(invalidUuidPatch.status).toBe(400);

    const invalidUuidDelete = await testApp.request("/tasks/not-a-uuid", {
      method: "DELETE",
      headers: { Authorization: "Bearer token-a1" },
    });
    expect(invalidUuidDelete.status).toBe(400);

    const invalidUuidComplete = await testApp.request(
      "/tasks/not-a-uuid/complete",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a1" },
      },
    );
    expect(invalidUuidComplete.status).toBe(400);

    // Crear tarea simple y archivarla
    const simpleRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Sacar basura",
        category: "Limpieza",
        basePoints: 10,
      }),
    });
    const { task: simpleTask } = taskResponseSchema.parse(
      await simpleRes.json(),
    );

    const emptyPatch = await testApp.request(`/tasks/${simpleTask.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(emptyPatch.status).toBe(400);

    await testApp.request(`/tasks/${simpleTask.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-a1" },
    });

    const completeArchivedRes = await testApp.request(
      `/tasks/${simpleTask.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a1" },
      },
    );
    expect(completeArchivedRes.status).toBe(409);

    // Crear tarea compound
    const compoundRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Hacer mercado",
        category: "Compras",
        basePoints: 40,
        type: "compound",
      }),
    });
    const { task: compoundTask } = taskResponseSchema.parse(
      await compoundRes.json(),
    );

    const completeCompoundRes = await testApp.request(
      `/tasks/${compoundTask.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-a1" },
      },
    );
    expect(completeCompoundRes.status).toBe(409);
  });

  it("aísla estrictamente tareas entre hogares (Hogar B recibe lista vacía y 404 por ID)", async () => {
    const { testApp } = createTestContext();

    const createRes = await testApp.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Ordenar despensa",
        category: "Cocina",
        basePoints: 12,
      }),
    });
    const { task: taskFromA } = taskResponseSchema.parse(
      await createRes.json(),
    );

    const listB = await testApp.request("/tasks", {
      headers: { Authorization: "Bearer token-b1" },
    });
    expect(listB.status).toBe(200);
    expect(taskListResponseSchema.parse(await listB.json()).tasks).toEqual([]);

    const patchB = await testApp.request(`/tasks/${taskFromA.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-b1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Intento externo" }),
    });
    expect(patchB.status).toBe(404);

    const deleteB = await testApp.request(`/tasks/${taskFromA.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-b1" },
    });
    expect(deleteB.status).toBe(404);

    const completeB = await testApp.request(`/tasks/${taskFromA.id}/complete`, {
      method: "POST",
      headers: { Authorization: "Bearer token-b1" },
    });
    expect(completeB.status).toBe(404);
  });
});
