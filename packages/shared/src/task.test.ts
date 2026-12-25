import { describe, expect, it } from "vitest";
import {
  completeTaskResponseSchema,
  createTaskInputSchema,
  listTasksQuerySchema,
  updateTaskInputSchema,
} from "./task.js";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";
const VALID_UUID_4 = "44444444-4444-4444-8444-444444444444";
const VALID_UUID_5 = "55555555-5555-4555-8555-555555555555";
const VALID_TIMESTAMP = "2026-01-15T12:30:00.000Z";

describe("task schemas", () => {
  it("valida createTaskInputSchema y aplica default type simple", () => {
    const parsed = createTaskInputSchema.parse({
      title: "  Lavar platos  ",
      category: "Cocina",
      basePoints: 15,
    });

    expect(parsed).toEqual({
      title: "Lavar platos",
      category: "Cocina",
      basePoints: 15,
      type: "simple",
    });

    const compound = createTaskInputSchema.parse({
      title: "Hacer mercado",
      category: "Compras",
      basePoints: 50,
      type: "compound",
    });

    expect(compound.type).toBe("compound");
  });

  it("valida updateTaskInputSchema, listTasksQuerySchema y completeTaskResponseSchema", () => {
    expect(
      updateTaskInputSchema.parse({ title: "  Barrer sala  ", basePoints: 20 }),
    ).toEqual({
      title: "Barrer sala",
      basePoints: 20,
    });

    expect(listTasksQuerySchema.parse({})).toEqual({
      status: "active",
    });

    expect(
      listTasksQuerySchema.parse({ category: "Limpieza", status: "archived" }),
    ).toEqual({
      category: "Limpieza",
      status: "archived",
    });

    const completePayload = {
      task: {
        id: VALID_UUID_1,
        householdId: VALID_UUID_2,
        title: "Lavar platos",
        category: "Cocina",
        type: "simple",
        basePoints: 10,
        status: "active",
        createdAt: VALID_TIMESTAMP,
        updatedAt: VALID_TIMESTAMP,
      },
      taskLog: {
        id: VALID_UUID_3,
        taskId: VALID_UUID_1,
        memberId: VALID_UUID_4,
        pointsEarned: 12,
        coinsEarned: 12,
        completedAt: VALID_TIMESTAMP,
      },
      points: {
        basePoints: 10,
        appliedBonusRate: 0.2,
        bonusApplied: true,
        bonusPoints: 2,
        pointsEarned: 12,
        coinsEarned: 12,
      },
      member: {
        id: VALID_UUID_4,
        householdId: VALID_UUID_2,
        userId: VALID_UUID_5,
        displayName: "Ana",
        companionId: null,
        companionChangedAt: null,
        xp: 12,
        coins: 12,
      },
    };

    expect(completeTaskResponseSchema.parse(completePayload)).toEqual(
      completePayload,
    );
  });

  it("rechaza títulos vacíos, categorías/tipos/estados inválidos, basePoints inválidos y update vacío", () => {
    expect(
      createTaskInputSchema.safeParse({
        title: "   ",
        category: "Cocina",
        basePoints: 10,
      }).success,
    ).toBe(false);

    expect(
      createTaskInputSchema.safeParse({
        title: "Lavar platos",
        category: "Jardin",
        basePoints: 10,
      }).success,
    ).toBe(false);

    expect(
      createTaskInputSchema.safeParse({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 10,
        type: "recurring",
      }).success,
    ).toBe(false);

    expect(
      createTaskInputSchema.safeParse({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 0,
      }).success,
    ).toBe(false);

    expect(
      createTaskInputSchema.safeParse({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: -5,
      }).success,
    ).toBe(false);

    expect(
      createTaskInputSchema.safeParse({
        title: "Lavar platos",
        category: "Cocina",
        basePoints: 12.5,
      }).success,
    ).toBe(false);

    expect(listTasksQuerySchema.safeParse({ status: "deleted" }).success).toBe(
      false,
    );

    expect(updateTaskInputSchema.safeParse({}).success).toBe(false);
    expect(updateTaskInputSchema.safeParse({ status: "invalid" }).success).toBe(
      false,
    );
  });
});
