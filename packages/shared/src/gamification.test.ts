import { describe, expect, it } from "vitest";
import {
  calculateTaskPointsInputSchema,
  companionAffinitySchema,
  compoundMissionItemInputSchema,
  compoundMissionPayoutSchema,
  compoundMissionProgressInputSchema,
  compoundMissionProgressResultSchema,
  memberProgressSchema,
  rankedLeaderboardEntrySchema,
  taskCategorySchema,
  taskPointsResultSchema,
  weeklyLeaderboardInputSchema,
} from "./gamification.js";

describe("gamification schemas", () => {
  it("valida categorías de tarea y afinidades de compañero válidas", () => {
    for (const category of ["Cocina", "Limpieza", "Compras", "Otros"]) {
      expect(taskCategorySchema.safeParse(category).success).toBe(true);
    }

    for (const affinity of ["Cocina", "Limpieza", "Compras"]) {
      expect(companionAffinitySchema.safeParse(affinity).success).toBe(true);
    }
  });

  it("valida entradas y salidas del motor de puntos", () => {
    expect(
      calculateTaskPointsInputSchema.safeParse({
        basePoints: 20,
        taskCategory: "Cocina",
        companionAffinity: "Cocina",
        bonusRate: 0.2,
      }).success,
    ).toBe(true);

    expect(
      calculateTaskPointsInputSchema.safeParse({
        basePoints: 15,
        taskCategory: "Otros",
        companionAffinity: null,
      }).success,
    ).toBe(true);

    expect(
      taskPointsResultSchema.safeParse({
        basePoints: 20,
        appliedBonusRate: 0.2,
        bonusApplied: true,
        bonusPoints: 4,
        pointsEarned: 24,
        coinsEarned: 24,
      }).success,
    ).toBe(true);
  });

  it("valida contratos de misiones compuestas", () => {
    expect(
      compoundMissionItemInputSchema.safeParse({ completedBy: "member-1" })
        .success,
    ).toBe(true);
    expect(
      compoundMissionItemInputSchema.safeParse({ completedBy: null }).success,
    ).toBe(true);

    expect(
      compoundMissionProgressInputSchema.safeParse({
        basePoints: 100,
        items: [{ completedBy: "member-1" }, { completedBy: null }],
        closureBonusRate: 0.25,
      }).success,
    ).toBe(true);

    expect(
      compoundMissionPayoutSchema.safeParse({
        memberId: "member-1",
        bonusPoints: 25,
      }).success,
    ).toBe(true);

    expect(
      compoundMissionProgressResultSchema.safeParse({
        totalItems: 2,
        completedItems: 2,
        percentage: 100,
        isCompleted: true,
        itemBasePoints: 50,
        contributorIds: ["member-1"],
        closureBonusTotal: 25,
        bonusPerContributor: 25,
        payouts: [{ memberId: "member-1", bonusPoints: 25 }],
      }).success,
    ).toBe(true);
  });

  it("valida ranking semanal y progreso de nivel", () => {
    expect(
      weeklyLeaderboardInputSchema.safeParse({
        memberId: "member-1",
        totalPoints: 120,
        lastLogAt: "2026-01-12T10:30:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      weeklyLeaderboardInputSchema.safeParse({
        memberId: "member-2",
        totalPoints: 0,
        lastLogAt: null,
      }).success,
    ).toBe(true);

    expect(
      rankedLeaderboardEntrySchema.safeParse({
        memberId: "member-1",
        totalPoints: 120,
        lastLogAt: "2026-01-12T10:30:00.000Z",
        rank: 1,
      }).success,
    ).toBe(true);

    expect(
      memberProgressSchema.safeParse({
        totalXp: 250,
        level: 3,
        currentLevelXp: 50,
        xpForNextLevel: 100,
        xpToNextLevel: 50,
        progressPercentage: 50,
      }).success,
    ).toBe(true);
  });

  it('rechaza categorías o afinidades inválidas incluyendo "Otros" en companionAffinitySchema', () => {
    expect(taskCategorySchema.safeParse("Jardinería").success).toBe(false);
    expect(companionAffinitySchema.safeParse("Otros").success).toBe(false);
    expect(companionAffinitySchema.safeParse("Mascotas").success).toBe(false);
  });

  it("rechaza puntos negativos o decimales", () => {
    expect(
      calculateTaskPointsInputSchema.safeParse({
        basePoints: -5,
        taskCategory: "Cocina",
      }).success,
    ).toBe(false);

    expect(
      calculateTaskPointsInputSchema.safeParse({
        basePoints: 12.5,
        taskCategory: "Cocina",
      }).success,
    ).toBe(false);

    expect(
      weeklyLeaderboardInputSchema.safeParse({
        memberId: "member-1",
        totalPoints: -1,
        lastLogAt: null,
      }).success,
    ).toBe(false);

    expect(
      memberProgressSchema.safeParse({
        totalXp: 10.5,
        level: 1,
        currentLevelXp: 10,
        xpForNextLevel: 100,
        xpToNextLevel: 90,
        progressPercentage: 10,
      }).success,
    ).toBe(false);
  });

  it("rechaza fechas ISO inválidas en lastLogAt", () => {
    expect(
      weeklyLeaderboardInputSchema.safeParse({
        memberId: "member-1",
        totalPoints: 40,
        lastLogAt: "not-an-iso-date",
      }).success,
    ).toBe(false);

    expect(
      rankedLeaderboardEntrySchema.safeParse({
        memberId: "member-1",
        totalPoints: 40,
        lastLogAt: "2026-01-12",
        rank: 1,
      }).success,
    ).toBe(false);
  });
});
