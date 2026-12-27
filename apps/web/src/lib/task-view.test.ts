import type { CompanionSummary, Task } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import {
  buildCompletionFeedback,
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
});
