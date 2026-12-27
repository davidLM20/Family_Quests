import { householdDetailResponseSchema } from "@family-quests/shared";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import type { Database } from "./db/index.js";
import {
  type AuthVerifier,
  createSupabaseJwtVerifier,
} from "./middleware/auth.js";
import {
  AlreadyInHouseholdError,
  createDrizzleHouseholdRepository,
  createInMemoryHouseholdRepository,
} from "./repositories/household.js";

const USER_A_ID = "11111111-1111-4111-8111-111111111111";
const USER_B_ID = "22222222-2222-4222-8222-222222222222";
const HOUSEHOLD_ID = "33333333-3333-4333-8333-333333333333";
const MEMBER_ID = "44444444-4444-4444-8444-444444444444";

const TOKEN_MAP: Record<string, string> = {
  "token-user-a": USER_A_ID,
  "token-user-b": USER_B_ID,
};

function createTestApp() {
  const authVerifier: AuthVerifier = async (token) => {
    const userId = TOKEN_MAP[token];
    return userId ? { userId } : null;
  };
  const householdRepo = createInMemoryHouseholdRepository();
  return createApp({ authVerifier, householdRepo });
}

describe("Households API (/households/*)", () => {
  it("devuelve 401 en GET /households/me, POST /households y POST /households/join sin token o con token inválido", async () => {
    const testApp = createTestApp();

    const noTokenMe = await testApp.request("/households/me");
    const invalidTokenMe = await testApp.request("/households/me", {
      headers: { Authorization: "Bearer invalid-token" },
    });
    const noTokenCreate = await testApp.request("/households", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    const invalidTokenCreate = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer bad-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    const noTokenJoin = await testApp.request("/households/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteCode: "ABCD1234", displayName: "Carlos" }),
    });
    const invalidTokenJoin = await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer bad-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: "ABCD1234", displayName: "Carlos" }),
    });

    expect(noTokenMe.status).toBe(401);
    expect(invalidTokenMe.status).toBe(401);
    expect(noTokenCreate.status).toBe(401);
    expect(invalidTokenCreate.status).toBe(401);
    expect(noTokenJoin.status).toBe(401);
    expect(invalidTokenJoin.status).toBe(401);
  });

  it("permite crear hogar al usuario A y unirse al usuario B con el inviteCode", async () => {
    const testApp = createTestApp();

    const initialMe = await testApp.request("/households/me", {
      headers: { Authorization: "Bearer token-user-a" },
    });
    expect(initialMe.status).toBe(404);

    const createResponse = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    expect(createResponse.status).toBe(201);

    const createdBody = householdDetailResponseSchema.parse(
      await createResponse.json(),
    );
    expect(createdBody.household.name).toBe("Casa López");
    expect(createdBody.household.inviteCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(createdBody.members).toHaveLength(1);
    expect(createdBody.members[0]?.userId).toBe(USER_A_ID);
    expect(createdBody.members[0]?.displayName).toBe("Ana");

    const joinResponse = await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-b",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inviteCode: createdBody.household.inviteCode,
        displayName: "Carlos",
      }),
    });
    expect(joinResponse.status).toBe(200);

    const joinedBody = householdDetailResponseSchema.parse(
      await joinResponse.json(),
    );
    expect(joinedBody.household.id).toBe(createdBody.household.id);
    expect(joinedBody.members).toHaveLength(2);

    const meResponse = await testApp.request("/households/me", {
      headers: { Authorization: "Bearer token-user-a" },
    });
    expect(meResponse.status).toBe(200);

    const meBody = householdDetailResponseSchema.parse(await meResponse.json());
    expect(meBody.members.map((m) => m.displayName)).toEqual(["Ana", "Carlos"]);
    expect(meBody.members.every((m) => m.companion === null)).toBe(true);
  });

  it("incluye member.companion poblado en GET /households/me cuando hay compañero asignado y null si no tiene", async () => {
    const authVerifier: AuthVerifier = async (token) => {
      const userId = TOKEN_MAP[token];
      return userId ? { userId } : null;
    };
    const householdRepo = createInMemoryHouseholdRepository();
    const companion = {
      id: "55555555-5555-4555-8555-555555555551",
      slug: "chef-fox",
      name: "Zorro Chef",
      affinityCategory: "Cocina" as const,
      bonusRate: 0.2,
    };
    householdRepo.seedCompanion(companion);

    const testApp = createApp({ authVerifier, householdRepo });

    const createRes = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    const created = householdDetailResponseSchema.parse(await createRes.json());
    expect(created.members[0]?.companion).toBeNull();

    await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-b",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inviteCode: created.household.inviteCode,
        displayName: "Carlos",
      }),
    });

    householdRepo.assignCompanion(USER_A_ID, companion.id);

    const meRes = await testApp.request("/households/me", {
      headers: { Authorization: "Bearer token-user-a" },
    });
    expect(meRes.status).toBe(200);
    const meBody = householdDetailResponseSchema.parse(await meRes.json());

    const ana = meBody.members.find((m) => m.userId === USER_A_ID);
    const carlos = meBody.members.find((m) => m.userId === USER_B_ID);
    expect(ana?.companion).toEqual(companion);
    expect(carlos?.companion).toBeNull();
  });

  it("devuelve 404 para código de invitación inexistente, 409 si el usuario ya tiene hogar y 400 para payload inválido", async () => {
    const testApp = createTestApp();

    const missingCodeResponse = await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inviteCode: "ZZZZ9999",
        displayName: "Ana",
      }),
    });
    expect(missingCodeResponse.status).toBe(404);

    const invalidCreateResponse = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "A", displayName: "" }),
    });
    expect(invalidCreateResponse.status).toBe(400);

    const invalidJoinResponse = await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: "123", displayName: "Ana" }),
    });
    expect(invalidJoinResponse.status).toBe(400);

    const createResponse = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    expect(createResponse.status).toBe(201);
    const createdBody = householdDetailResponseSchema.parse(
      await createResponse.json(),
    );

    const duplicateCreateResponse = await testApp.request("/households", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Otra Casa", displayName: "Ana" }),
    });
    expect(duplicateCreateResponse.status).toBe(409);

    const duplicateJoinResponse = await testApp.request("/households/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inviteCode: createdBody.household.inviteCode,
        displayName: "Ana",
      }),
    });
    expect(duplicateJoinResponse.status).toBe(409);
  });

  it("valida JWT HS256 firmados con SUPABASE_JWT_SECRET y rechaza tokens sin aud/role authenticated", async () => {
    const secret = "test-supabase-jwt-secret-value";
    const encodedSecret = new TextEncoder().encode(secret);
    const verifier = createSupabaseJwtVerifier(secret);

    const validToken = await new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("authenticated")
      .setSubject(USER_A_ID)
      .setExpirationTime("1h")
      .sign(encodedSecret);

    const missingClaimsToken = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(USER_A_ID)
      .setExpirationTime("1h")
      .sign(encodedSecret);

    const wrongAlgToken = await new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "HS512" })
      .setAudience("authenticated")
      .setSubject(USER_A_ID)
      .setExpirationTime("1h")
      .sign(encodedSecret);

    expect(await verifier(validToken)).toEqual({ userId: USER_A_ID });
    expect(await verifier(missingClaimsToken)).toBeNull();
    expect(await verifier(wrongAlgToken)).toBeNull();
    expect(await verifier("not-a-jwt")).toBeNull();
  });
});

describe("createDrizzleHouseholdRepository error mapping", () => {
  it("reintenta inviteCode ante DrizzleQueryError 23505 en households_invite_code_unique", async () => {
    const createdAt = new Date("2026-01-15T12:30:00.000Z");
    const inviteCollisionError = new DrizzleQueryError(
      "INSERT INTO households",
      [],
      Object.assign(new Error("duplicate key value"), {
        code: "23505",
        constraint_name: "households_invite_code_unique",
      }),
    );

    const transactionMock = vi
      .fn()
      .mockRejectedValueOnce(inviteCollisionError)
      .mockResolvedValueOnce({
        household: {
          id: HOUSEHOLD_ID,
          name: "Casa López",
          inviteCode: "RETRY123",
          createdAt: createdAt.toISOString(),
        },
        members: [
          {
            id: MEMBER_ID,
            householdId: HOUSEHOLD_ID,
            userId: USER_A_ID,
            displayName: "Ana",
            companionId: null,
            companionChangedAt: null,
            xp: 0,
            coins: 0,
          },
        ],
      });

    const mockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
      transaction: transactionMock,
    } as unknown as Database;

    const repo = createDrizzleHouseholdRepository(() => mockDb);
    const result = await repo.createWithMember({
      userId: USER_A_ID,
      name: "Casa López",
      displayName: "Ana",
    });

    expect(transactionMock).toHaveBeenCalledTimes(2);
    expect(result.household.inviteCode).toBe("RETRY123");
  });

  it("traduce DrizzleQueryError 23505 en members_user_id_unique a AlreadyInHouseholdError en createWithMember y joinByInviteCode", async () => {
    const userUniqueError = new DrizzleQueryError(
      "INSERT INTO members",
      [],
      Object.assign(new Error("duplicate key value"), {
        code: "23505",
        constraint_name: "members_user_id_unique",
      }),
    );

    const createMockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
      transaction: vi.fn().mockRejectedValue(userUniqueError),
    } as unknown as Database;

    const createRepo = createDrizzleHouseholdRepository(() => createMockDb);
    await expect(
      createRepo.createWithMember({
        userId: USER_A_ID,
        name: "Casa López",
        displayName: "Ana",
      }),
    ).rejects.toBeInstanceOf(AlreadyInHouseholdError);

    let selectCall = 0;
    const joinMockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) {
                return [];
              }
              return [
                {
                  id: HOUSEHOLD_ID,
                  name: "Casa López",
                  inviteCode: "ABCD1234",
                  createdAt: new Date("2026-01-15T12:30:00.000Z"),
                },
              ];
            },
          }),
        }),
      }),
      insert: () => ({
        values: async () => {
          throw userUniqueError;
        },
      }),
    } as unknown as Database;

    const joinRepo = createDrizzleHouseholdRepository(() => joinMockDb);
    await expect(
      joinRepo.joinByInviteCode({
        userId: USER_A_ID,
        inviteCode: "ABCD1234",
        displayName: "Ana",
      }),
    ).rejects.toBeInstanceOf(AlreadyInHouseholdError);
  });

  it("mapea el leftJoin de companions en getByUserId y joinByInviteCode de createDrizzleHouseholdRepository", async () => {
    const createdAt = new Date("2026-01-15T12:30:00.000Z");
    const companionRow = {
      id: "55555555-5555-4555-8555-555555555551",
      slug: "chef-fox",
      name: "Zorro Chef",
      affinityCategory: "Cocina",
      bonusRate: 0.2,
    };
    const memberARow = {
      id: MEMBER_ID,
      householdId: HOUSEHOLD_ID,
      userId: USER_A_ID,
      displayName: "Ana",
      companionId: companionRow.id,
      companionChangedAt: createdAt,
      xp: 30,
      coins: 15,
    };
    const memberBRow = {
      id: "66666666-6666-4666-8666-666666666666",
      householdId: HOUSEHOLD_ID,
      userId: USER_B_ID,
      displayName: "Carlos",
      companionId: null,
      companionChangedAt: null,
      xp: 0,
      coins: 0,
    };
    const householdRow = {
      id: HOUSEHOLD_ID,
      name: "Casa López",
      inviteCode: "ABCD1234",
      createdAt,
    };

    const leftJoinSpy = vi.fn(() => ({
      where: async () => [
        { member: memberARow, companion: companionRow },
        { member: memberBRow, companion: null },
      ],
    }));

    let getSelectCall = 0;
    const getMockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              getSelectCall += 1;
              if (getSelectCall === 1) {
                return [memberARow];
              }
              return [householdRow];
            },
          }),
          leftJoin: leftJoinSpy,
        }),
      }),
    } as unknown as Database;

    const getRepo = createDrizzleHouseholdRepository(() => getMockDb);
    const meResult = await getRepo.getByUserId(USER_A_ID);

    expect(leftJoinSpy).toHaveBeenCalledTimes(1);
    expect(meResult?.members[0]?.companion).toEqual({
      ...companionRow,
      affinityCategory: "Cocina",
    });
    expect(meResult?.members[1]?.companion).toBeNull();

    let joinSelectCall = 0;
    const joinMockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              joinSelectCall += 1;
              if (joinSelectCall === 1) {
                return [];
              }
              return [householdRow];
            },
          }),
          leftJoin: leftJoinSpy,
        }),
      }),
      insert: () => ({
        values: async () => undefined,
      }),
    } as unknown as Database;

    const joinRepo = createDrizzleHouseholdRepository(() => joinMockDb);
    const joinResult = await joinRepo.joinByInviteCode({
      userId: USER_B_ID,
      inviteCode: "ABCD1234",
      displayName: "Carlos",
    });

    expect(leftJoinSpy).toHaveBeenCalledTimes(2);
    expect(joinResult.members[0]?.companion).toEqual({
      ...companionRow,
      affinityCategory: "Cocina",
    });
    expect(joinResult.members[1]?.companion).toBeNull();
  });
});
