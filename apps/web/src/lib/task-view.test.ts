import type { CompanionSummary, Task } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import {
  buildCompletionFeedback,
  buildCompoundItemFeedback,
  countTasksByCategory,
  filterTasksByCategory,
  getTaskExpectedPoints,
  TASK_CATEGORY_FILTERS,
} from "./task-view.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const CHEF_FOX: CompanionSummary = {
  id: "44444444-4444-4444-8444-444444444444",
  slug: "chef-fox",
  name: "Zorro Chef",
  affinityCategory: "Cocina",
  bonusRate: 0.2,
};

const TASKS: Task[] = [
  {
    id: "33333333-3333-4333-8333-333333333331",
    householdId: HOUSEHOLD_ID,
    title: "Lavar platos",
    category: "Cocina",
    type: "simple",
    basePoints: 15,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "33333333-3333-4333-8333-333333333332",
    householdId: HOUSEHOLD_ID,
    title: "Barrer sala",
    category: "Limpieza",
    type: "simple",
    basePoints: 20,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    householdId: HOUSEHOLD_ID,
    title: "Comprar frutas",
    category: "Compras",
    type: "simple",
    basePoints: 25,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "33333333-3333-4333-8333-333333333334",
    householdId: HOUSEHOLD_ID,
    title: "Regar plantas",
    category: "Otros",
    type: "simple",
    basePoints: 10,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

describe("task-view helpers", () => {
  it("filtra y cuenta tareas por Todas y por cada categoría", () => {
    expect(TASK_CATEGORY_FILTERS).toEqual([
      "Todas",
      "Cocina",
      "Limpieza",
      "Compras",
      "Otros",
    ]);

    expect(countTasksByCategory(TASKS)).toEqual({
      Todas: 4,
      Cocina: 1,
      Limpieza: 1,
      Compras: 1,
      Otros: 1,
    });

    expect(filterTasksByCategory(TASKS, "Todas")).toHaveLength(4);
    expect(filterTasksByCategory(TASKS, "Cocina").map((t) => t.title)).toEqual([
      "Lavar platos",
    ]);
    expect(
      filterTasksByCategory(TASKS, "Limpieza").map((t) => t.title),
    ).toEqual(["Barrer sala"]);
    expect(filterTasksByCategory(TASKS, "Compras").map((t) => t.title)).toEqual(
      ["Comprar frutas"],
    );
    expect(filterTasksByCategory(TASKS, "Otros").map((t) => t.title)).toEqual([
      "Regar plantas",
    ]);
  });

  it("calcula puntos esperados delegando a calculateTaskPoints con y sin afinidad del compañero", () => {
    const kitchenTask = TASKS[0];
    const cleanTask = TASKS[1];
    expect(kitchenTask).toBeDefined();
    expect(cleanTask).toBeDefined();
    if (!kitchenTask || !cleanTask) {
      return;
    }

    const withBonus = getTaskExpectedPoints(kitchenTask, CHEF_FOX);
    expect(withBonus.bonusApplied).toBe(true);
    expect(withBonus.pointsEarned).toBe(18);

    const withoutMatch = getTaskExpectedPoints(cleanTask, CHEF_FOX);
    expect(withoutMatch.bonusApplied).toBe(false);
    expect(withoutMatch.pointsEarned).toBe(20);

    const withoutCompanion = getTaskExpectedPoints(kitchenTask, null);
    expect(withoutCompanion.bonusApplied).toBe(false);
    expect(withoutCompanion.pointsEarned).toBe(15);
  });

  it("construye micro-feedback con bono + nombre de compañero, con bono sin metadatos y sin bono", () => {
    const kitchenTask = TASKS[0];
    const cleanTask = TASKS[1];
    expect(kitchenTask).toBeDefined();
    expect(cleanTask).toBeDefined();
    if (!kitchenTask || !cleanTask) {
      return;
    }

    const withCompanionBonus = buildCompletionFeedback({
      task: kitchenTask,
      points: {
        pointsEarned: 18,
        bonusApplied: true,
        appliedBonusRate: 0.2,
      },
      companion: CHEF_FOX,
    });
    expect(withCompanionBonus.bonusApplied).toBe(true);
    expect(withCompanionBonus.bonusLabel).toBe("+20% · Zorro Chef");
    expect(withCompanionBonus.companionReaction).toContain("Zorro Chef");
    expect(withCompanionBonus.ariaAnnouncement).toContain("+18 pts");

    const withFallbackBonus = buildCompletionFeedback({
      task: kitchenTask,
      points: {
        pointsEarned: 18,
        bonusApplied: true,
        appliedBonusRate: 0.2,
      },
      companion: null,
    });
    expect(withFallbackBonus.bonusApplied).toBe(true);
    expect(withFallbackBonus.bonusLabel).toBe("Bono +20%");
    expect(withFallbackBonus.companionReaction).toContain("+20%");

    const withoutBonus = buildCompletionFeedback({
      task: cleanTask,
      points: {
        pointsEarned: 20,
        bonusApplied: false,
        appliedBonusRate: 0,
      },
      companion: CHEF_FOX,
    });
    expect(withoutBonus.bonusApplied).toBe(false);
    expect(withoutBonus.bonusLabel).toBeNull();
    expect(withoutBonus.companionReaction).toBeNull();
    expect(withoutBonus.ariaAnnouncement).toBe(
      "Barrer sala completada: +20 pts.",
    );

    const zeroRateBonus = buildCompletionFeedback({
      task: kitchenTask,
      points: {
        pointsEarned: 15,
        bonusApplied: true,
        appliedBonusRate: 0,
      },
      companion: null,
    });
    expect(zeroRateBonus.bonusApplied).toBe(false);
    expect(zeroRateBonus.bonusLabel).toBeNull();
    expect(zeroRateBonus.companionReaction).toBeNull();
    expect(zeroRateBonus.ariaAnnouncement).toBe(
      "Lavar platos completada: +15 pts.",
    );
  });

  it("formatea micro-feedback de misión compuesta para puntos parciales, bono de compañero, bono de cierre y antifarming", () => {
    const marketTask = {
      id: "33333333-3333-4333-8333-333333333333",
      title: "Hacer mercado",
    };
    const memberId = "22222222-2222-4222-8222-222222222222";
    const marketOwl: CompanionSummary = {
      id: "44444444-4444-4444-8444-444444444445",
      slug: "market-owl",
      name: "Búho Mercader",
      affinityCategory: "Compras",
      bonusRate: 0.2,
    };

    // Parcial sin afinidad
    const partialOnly = buildCompoundItemFeedback({
      task: marketTask,
      item: { label: "Leche" },
      points: { pointsEarned: 20, bonusApplied: false, appliedBonusRate: 0 },
      progress: { isCompleted: false, bonusPerContributor: 0, payouts: [] },
      currentMemberId: memberId,
      companion: null,
    });
    expect(partialOnly).not.toBeNull();
    expect(partialOnly?.pointsEarned).toBe(20);
    expect(partialOnly?.bonusApplied).toBe(false);
    expect(partialOnly?.taskTitle).toBe("Hacer mercado · Leche");

    // Parcial con compañero + cierre 100% con bono de cierre
    const closureWithCompanion = buildCompoundItemFeedback({
      task: marketTask,
      item: { label: "Pan" },
      points: { pointsEarned: 16, bonusApplied: true, appliedBonusRate: 0.2 },
      progress: {
        isCompleted: true,
        bonusPerContributor: 5,
        payouts: [{ memberId, bonusPoints: 5 }],
      },
      currentMemberId: memberId,
      companion: marketOwl,
    });
    expect(closureWithCompanion?.pointsEarned).toBe(21);
    expect(closureWithCompanion?.bonusApplied).toBe(true);
    expect(closureWithCompanion?.bonusLabel).toContain("+20% · Búho Mercader");
    expect(closureWithCompanion?.bonusLabel).toContain("Bono de cierre +5 pts");
    expect(closureWithCompanion?.companionReaction).toContain("100%");
    expect(closureWithCompanion?.companionReaction).toContain("Búho Mercader");

    // Antifarming (points: null y no cerrada) -> null
    const noPoints = buildCompoundItemFeedback({
      task: marketTask,
      item: { label: "Leche" },
      points: null,
      progress: { isCompleted: false, bonusPerContributor: 0, payouts: [] },
      currentMemberId: memberId,
      companion: marketOwl,
    });
    expect(noPoints).toBeNull();
  });
});
