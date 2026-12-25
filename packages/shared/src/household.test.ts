import { describe, expect, it } from "vitest";
import {
  createHouseholdInputSchema,
  householdDetailResponseSchema,
  joinHouseholdInputSchema,
} from "./household.js";

describe("household schemas", () => {
  it("valida payloads correctos de createHouseholdInputSchema", () => {
    const result = createHouseholdInputSchema.safeParse({
      name: "  Casa López  ",
      displayName: "  Ana  ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Casa López",
        displayName: "Ana",
      });
    }
  });

  it("valida payloads correctos de joinHouseholdInputSchema", () => {
    const result = joinHouseholdInputSchema.safeParse({
      inviteCode: "  ABCD1234  ",
      displayName: "Carlos",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        inviteCode: "ABCD1234",
        displayName: "Carlos",
      });
    }
  });

  it("valida payloads correctos de householdDetailResponseSchema", () => {
    const payload = {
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

    const result = householdDetailResponseSchema.safeParse(payload);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(payload);
    }
  });

  it("rechaza nombres vacíos o demasiado cortos", () => {
    expect(
      createHouseholdInputSchema.safeParse({ name: "   ", displayName: "Ana" })
        .success,
    ).toBe(false);
    expect(
      createHouseholdInputSchema.safeParse({ name: "A", displayName: "Ana" })
        .success,
    ).toBe(false);
    expect(
      createHouseholdInputSchema.safeParse({
        name: "Casa López",
        displayName: "   ",
      }).success,
    ).toBe(false);
    expect(
      joinHouseholdInputSchema.safeParse({
        inviteCode: "ABCD1234",
        displayName: "",
      }).success,
    ).toBe(false);
  });

  it("rechaza códigos de invitación demasiado cortos o demasiado largos", () => {
    expect(
      joinHouseholdInputSchema.safeParse({
        inviteCode: "ABC12",
        displayName: "Carlos",
      }).success,
    ).toBe(false);
    expect(
      joinHouseholdInputSchema.safeParse({
        inviteCode: "ABCDEFGHIJKLMNOPQ",
        displayName: "Carlos",
      }).success,
    ).toBe(false);
  });

  it("rechaza UUIDs inválidos en householdDetailResponseSchema", () => {
    const result = householdDetailResponseSchema.safeParse({
      household: {
        id: "not-a-uuid",
        name: "Casa López",
        inviteCode: "ABCD1234",
        createdAt: "2026-01-15T12:30:00.000Z",
      },
      members: [
        {
          id: "bad-member-id",
          householdId: "11111111-1111-4111-8111-111111111111",
          userId: "bad-user-id",
          displayName: "Ana",
          companionId: null,
          companionChangedAt: null,
          xp: 0,
          coins: 0,
        },
      ],
    });

    expect(result.success).toBe(false);
  });
});
