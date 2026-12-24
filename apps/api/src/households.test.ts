import { householdDetailResponseSchema } from "@family-quests/shared";
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import {
  type AuthVerifier,
  createSupabaseJwtVerifier,
} from "./middleware/auth.js";
import { createInMemoryHouseholdRepository } from "./repositories/household.js";

const USER_A_ID = "11111111-1111-4111-8111-111111111111";
const USER_B_ID = "22222222-2222-4222-8222-222222222222";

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

  it("valida JWT firmados con SUPABASE_JWT_SECRET usando createSupabaseJwtVerifier", async () => {
    const secret = "test-supabase-jwt-secret-value";
    const verifier = createSupabaseJwtVerifier(secret);
    const validToken = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(USER_A_ID)
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));

    expect(await verifier(validToken)).toEqual({ userId: USER_A_ID });
    expect(await verifier("not-a-jwt")).toBeNull();
  });
});
