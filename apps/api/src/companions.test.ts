import {
  BASE_COMPANIONS,
  companionListResponseSchema,
  completeTaskResponseSchema,
  equipCompanionResponseSchema,
  type Member,
} from "@family-quests/shared";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { companions } from "./db/schema.js";
import { type SeedDatabase, seedBaseCompanions } from "./db/seed-companions.js";
import type { AuthVerifier } from "./middleware/auth.js";
import {
  BASE_COMPANION_IDS,
  createInMemoryCompanionRepository,
} from "./repositories/companion.js";
import { createInMemoryTaskRepository } from "./repositories/task.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const OUTSIDER_USER_ID = "33333333-3333-4333-8333-333333333399";
const MISSING_COMPANION_ID = "99999999-9999-4999-8999-999999999999";

function createTestAuthVerifier(): AuthVerifier {
  return async (token: string) => {
    if (token === "token-member") {
      return { userId: USER_ID };
    }
    if (token === "token-outsider") {
      return { userId: OUTSIDER_USER_ID };
    }
    return null;
  };
}

function createInitialMember(): Member {
  return {
    id: MEMBER_ID,
    householdId: HOUSEHOLD_ID,
    userId: USER_ID,
    displayName: "Ana",
    companionId: null,
    companionChangedAt: null,
    xp: 0,
    coins: 0,
    companion: null,
  };
}

describe("companions API", () => {
  it("rechaza con 401 si falta JWT o el token es inválido en GET y PATCH", async () => {
    const companionRepo = createInMemoryCompanionRepository();
    const app = createApp({
      authVerifier: createTestAuthVerifier(),
      companionRepo,
    });

    const resListNoAuth = await app.request("/companions");
    expect(resListNoAuth.status).toBe(401);

    const resListBadAuth = await app.request("/companions", {
      headers: { Authorization: "Bearer bad-token" },
    });
    expect(resListBadAuth.status).toBe(401);

    const resEquipNoAuth = await app.request("/companions/equip", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(resEquipNoAuth.status).toBe(401);

    const resEquipBadAuth = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer bad-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(resEquipBadAuth.status).toBe(401);
  });

  it("valida 400 (JSON/UUID), 403 (sin hogar) y 404 (compañero inexistente)", async () => {
    const companionRepo = createInMemoryCompanionRepository();
    companionRepo.seedMember(createInitialMember());
    const app = createApp({
      authVerifier: createTestAuthVerifier(),
      companionRepo,
    });

    const badJson = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: "{not-json",
    });
    expect(badJson.status).toBe(400);

    const badUuid = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: "not-a-uuid" }),
    });
    expect(badUuid.status).toBe(400);

    const noHousehold = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-outsider",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(noHousehold.status).toBe(403);

    const missingCompanion = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: MISSING_COMPANION_ID }),
    });
    expect(missingCompanion.status).toBe(404);
  });

  it("lista los 3 compañeros ordenados por slug y aplica cooldown semanal lunes-domingo UTC", async () => {
    let currentTime = new Date("2026-01-14T10:00:00.000Z"); // Miércoles
    const companionRepo = createInMemoryCompanionRepository({
      now: () => currentTime,
    });
    companionRepo.seedMember(createInitialMember());

    const app = createApp({
      authVerifier: createTestAuthVerifier(),
      companionRepo,
    });

    const listRes = await app.request("/companions", {
      headers: { Authorization: "Bearer token-member" },
    });
    expect(listRes.status).toBe(200);
    const listBody = companionListResponseSchema.parse(await listRes.json());
    expect(listBody.companions.map((c) => c.slug)).toEqual([
      "emberwolf",
      "irondrake",
      "mossowl",
    ]);

    // Primer equipamiento (miércoles)
    const firstEquipRes = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(firstEquipRes.status).toBe(200);
    const firstEquip = equipCompanionResponseSchema.parse(
      await firstEquipRes.json(),
    );
    expect(firstEquip.companion.slug).toBe("emberwolf");
    expect(firstEquip.member.companionId).toBe(BASE_COMPANION_IDS.emberwolf);
    expect(firstEquip.member.companionChangedAt).toBe(
      "2026-01-14T10:00:00.000Z",
    );
    expect(firstEquip.nextChangeAllowedAt).toBe("2026-01-19T00:00:00.000Z");

    // Re-equipar el mismo compañero es idempotente y no altera companionChangedAt
    currentTime = new Date("2026-01-16T12:00:00.000Z");
    const sameEquipRes = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(sameEquipRes.status).toBe(200);
    const sameEquip = equipCompanionResponseSchema.parse(
      await sameEquipRes.json(),
    );
    expect(sameEquip.member.companionChangedAt).toBe(
      "2026-01-14T10:00:00.000Z",
    );

    // Intentar cambiar a otro compañero en la misma semana (domingo 23:59:59Z) -> 409
    currentTime = new Date("2026-01-18T23:59:59.000Z");
    const blockedRes = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.mossowl }),
    });
    expect(blockedRes.status).toBe(409);
    const blockedBody = (await blockedRes.json()) as {
      error: string;
      nextChangeAllowedAt: string;
    };
    expect(blockedBody.nextChangeAllowedAt).toBe("2026-01-19T00:00:00.000Z");

    // Avanzar el reloj al lunes 00:00:00.000Z -> permite cambiar
    currentTime = new Date("2026-01-19T00:00:00.000Z");
    const allowedRes = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.mossowl }),
    });
    expect(allowedRes.status).toBe(200);
    const allowedEquip = equipCompanionResponseSchema.parse(
      await allowedRes.json(),
    );
    expect(allowedEquip.companion.slug).toBe("mossowl");
    expect(allowedEquip.member.companionChangedAt).toBe(
      "2026-01-19T00:00:00.000Z",
    );
    expect(allowedEquip.nextChangeAllowedAt).toBe("2026-01-26T00:00:00.000Z");
  });

  it("aplica el bono +20% de inmediato al completar una tarea afín tras equipar emberwolf", async () => {
    const taskRepo = createInMemoryTaskRepository();
    const initialMember = createInitialMember();
    taskRepo.seedMember(initialMember);

    const companionRepo = createInMemoryCompanionRepository({
      now: () => new Date("2026-01-14T10:00:00.000Z"),
      onMemberUpdated: (updatedMember) => {
        if (updatedMember.companion) {
          taskRepo.seedCompanion(updatedMember.companion);
        }
        taskRepo.seedMember(updatedMember);
      },
    });
    companionRepo.seedMember(initialMember);

    const app = createApp({
      authVerifier: createTestAuthVerifier(),
      taskRepo,
      companionRepo,
    });

    const equipRes = await app.request("/companions/equip", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companionId: BASE_COMPANION_IDS.emberwolf }),
    });
    expect(equipRes.status).toBe(200);

    const createTaskRes = await app.request("/tasks", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-member",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Preparar cena",
        category: "Cocina",
        basePoints: 20,
        type: "simple",
      }),
    });
    expect(createTaskRes.status).toBe(201);
    const createdTask = (await createTaskRes.json()) as {
      task: { id: string };
    };

    const completeRes = await app.request(
      `/tasks/${createdTask.task.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: "Bearer token-member" },
      },
    );
    expect(completeRes.status).toBe(201);
    const completed = completeTaskResponseSchema.parse(
      await completeRes.json(),
    );
    expect(completed.points.bonusApplied).toBe(true);
    expect(completed.points.pointsEarned).toBe(24);
    expect(completed.member.xp).toBe(24);
    expect(completed.member.coins).toBe(24);
  });

  it("seedBaseCompanions ejecuta upsert idempotente con los 3 compañeros base", async () => {
    const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const insert = vi.fn().mockReturnValue({ values });
    const mockDb = { insert } as unknown as SeedDatabase;

    await seedBaseCompanions(mockDb);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(companions);
    expect(values).toHaveBeenCalledWith(
      BASE_COMPANIONS.map((companion) => ({
        slug: companion.slug,
        name: companion.name,
        affinityCategory: companion.affinityCategory,
        bonusRate: companion.bonusRate,
      })),
    );
    expect(onConflictDoUpdate).toHaveBeenCalledTimes(1);
    expect(onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        target: companions.slug,
      }),
    );
  });
});
