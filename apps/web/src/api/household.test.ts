import { describe, expect, it, vi } from "vitest";
import { createHousehold, getMyHousehold, joinHousehold } from "./household.js";

const BASE_URL = "http://localhost:3001/";
const TOKEN = "jwt-test-token";

const VALID_DETAIL = {
  household: {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Casa López",
    inviteCode: "ABCD1234",
    createdAt: "2026-01-15T12:30:00.000Z",
  },
  members: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      householdId: "11111111-1111-4111-8111-111111111111",
      userId: "33333333-3333-4333-8333-333333333333",
      displayName: "Ana",
      companionId: null,
      companionChangedAt: null,
      xp: 0,
      coins: 0,
    },
  ],
};

describe("household API client", () => {
  it("getMyHousehold devuelve null ante 404", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 404 }));

    const result = await getMyHousehold(BASE_URL, TOKEN, mockFetch);

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/households/me",
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
      },
    );
    expect(result).toBeNull();
  });

  it("getMyHousehold parsea con Zod ante 200", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_DETAIL), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await getMyHousehold(BASE_URL, TOKEN, mockFetch);

    expect(result).toEqual(VALID_DETAIL);
  });

  it("getMyHousehold lanza error ante 401 o JSON inválido", async () => {
    const unauthorizedFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      getMyHousehold(BASE_URL, TOKEN, unauthorizedFetch),
    ).rejects.toThrow("Unauthorized");

    const invalidPayloadFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ household: { id: "bad" }, members: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      getMyHousehold(BASE_URL, TOKEN, invalidPayloadFetch),
    ).rejects.toThrow();
  });

  it("createHousehold envía Authorization Bearer y valida la respuesta con Zod", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_DETAIL), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await createHousehold(
      BASE_URL,
      TOKEN,
      { name: "Casa López", displayName: "Ana" },
      mockFetch,
    );

    expect(mockFetch).toHaveBeenCalledWith("http://localhost:3001/households", {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa López", displayName: "Ana" }),
    });
    expect(result).toEqual(VALID_DETAIL);
  });

  it("joinHousehold envía Authorization Bearer y valida la respuesta con Zod", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_DETAIL), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await joinHousehold(
      BASE_URL,
      TOKEN,
      { inviteCode: "ABCD1234", displayName: "Carlos" },
      mockFetch,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/households/join",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inviteCode: "ABCD1234", displayName: "Carlos" }),
      },
    );
    expect(result).toEqual(VALID_DETAIL);
  });
});
