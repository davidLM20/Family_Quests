import { describe, expect, it } from "vitest";
import {
  calculateCompoundMissionProgress,
  calculateMemberProgress,
  calculateTaskPoints,
  pointsToXp,
  rankWeeklyLeaderboard,
  type WeeklyLeaderboardEntryInput,
} from "./points-engine.js";

describe("calculateTaskPoints", () => {
  it("aplica +20% cuando la afinidad del compañero coincide con la categoría", () => {
    expect(
      calculateTaskPoints({
        basePoints: 50,
        taskCategory: "Cocina",
        companionAffinity: "Cocina",
      }),
    ).toEqual({
      basePoints: 50,
      appliedBonusRate: 0.2,
      bonusApplied: true,
      bonusPoints: 10,
      pointsEarned: 60,
      coinsEarned: 60,
    });
  });

  it("no aplica bono cuando la afinidad es distinta", () => {
    expect(
      calculateTaskPoints({
        basePoints: 50,
        taskCategory: "Cocina",
        companionAffinity: "Limpieza",
      }),
    ).toEqual({
      basePoints: 50,
      appliedBonusRate: 0,
      bonusApplied: false,
      bonusPoints: 0,
      pointsEarned: 50,
      coinsEarned: 50,
    });
  });

  it("no aplica bono sin compañero (null o undefined)", () => {
    expect(
      calculateTaskPoints({
        basePoints: 40,
        taskCategory: "Compras",
        companionAffinity: null,
      }),
    ).toEqual({
      basePoints: 40,
      appliedBonusRate: 0,
      bonusApplied: false,
      bonusPoints: 0,
      pointsEarned: 40,
      coinsEarned: 40,
    });

    expect(
      calculateTaskPoints({
        basePoints: 40,
        taskCategory: "Compras",
      }),
    ).toEqual({
      basePoints: 40,
      appliedBonusRate: 0,
      bonusApplied: false,
      bonusPoints: 0,
      pointsEarned: 40,
      coinsEarned: 40,
    });
  });

  it('nunca activa bono en la categoría "Otros"', () => {
    expect(
      calculateTaskPoints({
        basePoints: 30,
        taskCategory: "Otros",
        companionAffinity: "Cocina",
      }),
    ).toEqual({
      basePoints: 30,
      appliedBonusRate: 0,
      bonusApplied: false,
      bonusPoints: 0,
      pointsEarned: 30,
      coinsEarned: 30,
    });
  });

  it("retorna 0 puntos cuando basePoints es 0", () => {
    expect(
      calculateTaskPoints({
        basePoints: 0,
        taskCategory: "Limpieza",
        companionAffinity: "Limpieza",
      }),
    ).toEqual({
      basePoints: 0,
      appliedBonusRate: 0.2,
      bonusApplied: true,
      bonusPoints: 0,
      pointsEarned: 0,
      coinsEarned: 0,
    });
  });

  it("redondea correctamente los casos 12 -> 14, 13 -> 16 y 15 -> 18", () => {
    expect(
      calculateTaskPoints({
        basePoints: 12,
        taskCategory: "Cocina",
        companionAffinity: "Cocina",
      }),
    ).toMatchObject({ pointsEarned: 14, bonusPoints: 2, coinsEarned: 14 });

    expect(
      calculateTaskPoints({
        basePoints: 13,
        taskCategory: "Limpieza",
        companionAffinity: "Limpieza",
      }),
    ).toMatchObject({ pointsEarned: 16, bonusPoints: 3, coinsEarned: 16 });

    expect(
      calculateTaskPoints({
        basePoints: 15,
        taskCategory: "Compras",
        companionAffinity: "Compras",
      }),
    ).toMatchObject({ pointsEarned: 18, bonusPoints: 3, coinsEarned: 18 });
  });

  it("lanza RangeError ante basePoints negativos o no enteros y bonusRate inválido", () => {
    expect(() =>
      calculateTaskPoints({ basePoints: -1, taskCategory: "Cocina" }),
    ).toThrow(RangeError);
    expect(() =>
      calculateTaskPoints({ basePoints: 12.5, taskCategory: "Cocina" }),
    ).toThrow(RangeError);
    expect(() =>
      calculateTaskPoints({
        basePoints: 10,
        taskCategory: "Cocina",
        bonusRate: -0.1,
      }),
    ).toThrow(RangeError);
    expect(() =>
      calculateTaskPoints({
        basePoints: 10,
        taskCategory: "Cocina",
        bonusRate: Number.POSITIVE_INFINITY,
      }),
    ).toThrow(RangeError);
  });
});

describe("calculateCompoundMissionProgress", () => {
  it("maneja lista vacía con 0%, isCompleted false y payouts vacío", () => {
    expect(
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [],
      }),
    ).toEqual({
      totalItems: 0,
      completedItems: 0,
      percentage: 0,
      isCompleted: false,
      itemBasePoints: 0,
      contributorIds: [],
      closureBonusTotal: 0,
      bonusPerContributor: 0,
      payouts: [],
    });
  });

  it("calcula avance parcial sin otorgar bono de cierre", () => {
    expect(
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [
          { completedBy: "member-1" },
          { completedBy: null },
          { completedBy: "member-2" },
          { completedBy: null },
        ],
      }),
    ).toEqual({
      totalItems: 4,
      completedItems: 2,
      percentage: 50,
      isCompleted: false,
      itemBasePoints: 25,
      contributorIds: ["member-1", "member-2"],
      closureBonusTotal: 0,
      bonusPerContributor: 0,
      payouts: [],
    });
  });

  it("otorga el 100% del bono de cierre a un único contribuidor", () => {
    expect(
      calculateCompoundMissionProgress({
        basePoints: 80,
        items: [{ completedBy: "member-1" }, { completedBy: "member-1" }],
      }),
    ).toEqual({
      totalItems: 2,
      completedItems: 2,
      percentage: 100,
      isCompleted: true,
      itemBasePoints: 40,
      contributorIds: ["member-1"],
      closureBonusTotal: 20,
      bonusPerContributor: 20,
      payouts: [{ memberId: "member-1", bonusPoints: 20 }],
    });
  });

  it("reparte el bono entre contribuidores únicos sin duplicar por múltiples ítems", () => {
    expect(
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [
          { completedBy: "member-b" },
          { completedBy: "member-a" },
          { completedBy: "member-b" },
          { completedBy: "member-a" },
        ],
      }),
    ).toEqual({
      totalItems: 4,
      completedItems: 4,
      percentage: 100,
      isCompleted: true,
      itemBasePoints: 25,
      contributorIds: ["member-b", "member-a"],
      closureBonusTotal: 25,
      bonusPerContributor: 13,
      payouts: [
        { memberId: "member-b", bonusPoints: 13 },
        { memberId: "member-a", bonusPoints: 13 },
      ],
    });
  });

  it("recalcula el estado a incompleto al añadir un ítem pendiente", () => {
    const completedItems = [
      { completedBy: "member-1" },
      { completedBy: "member-2" },
    ];
    const completed = calculateCompoundMissionProgress({
      basePoints: 100,
      items: completedItems,
    });
    expect(completed.isCompleted).toBe(true);
    expect(completed.payouts).toHaveLength(2);

    const reopened = calculateCompoundMissionProgress({
      basePoints: 100,
      items: [...completedItems, { completedBy: null }],
    });
    expect(reopened).toEqual({
      totalItems: 3,
      completedItems: 2,
      percentage: 67,
      isCompleted: false,
      itemBasePoints: 33,
      contributorIds: ["member-1", "member-2"],
      closureBonusTotal: 0,
      bonusPerContributor: 0,
      payouts: [],
    });
  });

  it("evita imprecisión IEEE-754 al redondear porcentaje (23/40 -> 58%)", () => {
    const items = Array.from({ length: 40 }, (_, index) => ({
      completedBy: index < 23 ? "member-1" : null,
    }));

    expect(
      calculateCompoundMissionProgress({
        basePoints: 400,
        items,
      }),
    ).toMatchObject({
      totalItems: 40,
      completedItems: 23,
      percentage: 58,
      isCompleted: false,
    });
  });

  it("lanza RangeError en entradas inválidas", () => {
    expect(() =>
      calculateCompoundMissionProgress({ basePoints: -10, items: [] }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCompoundMissionProgress({ basePoints: 10.5, items: [] }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [],
        closureBonusRate: -0.25,
      }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [],
        closureBonusRate: Number.NaN,
      }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCompoundMissionProgress({
        basePoints: 100,
        items: [{ completedBy: "" }],
      }),
    ).toThrow(RangeError);
  });
});

describe("rankWeeklyLeaderboard", () => {
  it("ordena por totalPoints descendente con rank 1-indexado", () => {
    const ranked = rankWeeklyLeaderboard([
      {
        memberId: "m-2",
        totalPoints: 80,
        lastLogAt: "2026-01-12T10:00:00.000Z",
      },
      {
        memberId: "m-1",
        totalPoints: 150,
        lastLogAt: "2026-01-12T12:00:00.000Z",
      },
      {
        memberId: "m-3",
        totalPoints: 110,
        lastLogAt: "2026-01-12T11:00:00.000Z",
      },
    ]);

    expect(ranked.map((e) => ({ memberId: e.memberId, rank: e.rank }))).toEqual(
      [
        { memberId: "m-1", rank: 1 },
        { memberId: "m-3", rank: 2 },
        { memberId: "m-2", rank: 3 },
      ],
    );
  });

  it("desempata por lastLogAt más temprano cuando los puntos son iguales", () => {
    const ranked = rankWeeklyLeaderboard([
      {
        memberId: "m-late",
        totalPoints: 100,
        lastLogAt: "2026-01-12T15:00:00.000Z",
      },
      {
        memberId: "m-early",
        totalPoints: 100,
        lastLogAt: "2026-01-12T09:00:00.000Z",
      },
    ]);

    expect(ranked[0]).toMatchObject({ memberId: "m-early", rank: 1 });
    expect(ranked[1]).toMatchObject({ memberId: "m-late", rank: 2 });
  });

  it("posiciona lastLogAt definido antes que null en empate exacto", () => {
    const ranked = rankWeeklyLeaderboard([
      { memberId: "m-null", totalPoints: 0, lastLogAt: null },
      {
        memberId: "m-logged",
        totalPoints: 0,
        lastLogAt: "2026-01-12T08:00:00.000Z",
      },
    ]);

    expect(ranked[0]).toMatchObject({ memberId: "m-logged", rank: 1 });
    expect(ranked[1]).toMatchObject({ memberId: "m-null", rank: 2 });
  });

  it("desempata de forma determinista por memberId ascendente en empate total", () => {
    const ranked = rankWeeklyLeaderboard([
      {
        memberId: "member-c",
        totalPoints: 50,
        lastLogAt: "2026-01-12T08:00:00.000Z",
      },
      {
        memberId: "member-a",
        totalPoints: 50,
        lastLogAt: "2026-01-12T08:00:00.000Z",
      },
      {
        memberId: "member-b",
        totalPoints: 50,
        lastLogAt: "2026-01-12T08:00:00.000Z",
      },
    ]);

    expect(ranked.map((e) => e.memberId)).toEqual([
      "member-a",
      "member-b",
      "member-c",
    ]);
  });

  it("retorna lista vacía cuando no hay entradas", () => {
    expect(rankWeeklyLeaderboard([])).toEqual([]);
  });

  it("no muta el array de entrada", () => {
    const entries: WeeklyLeaderboardEntryInput[] = [
      {
        memberId: "m-2",
        totalPoints: 40,
        lastLogAt: "2026-01-12T10:00:00.000Z",
      },
      {
        memberId: "m-1",
        totalPoints: 90,
        lastLogAt: "2026-01-12T09:00:00.000Z",
      },
    ];
    const snapshot = structuredClone(entries);

    rankWeeklyLeaderboard(entries);

    expect(entries).toEqual(snapshot);
  });

  it("lanza RangeError en fecha inválida, memberId vacío o puntaje negativo/no entero", () => {
    expect(() =>
      rankWeeklyLeaderboard([
        { memberId: "", totalPoints: 10, lastLogAt: null },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      rankWeeklyLeaderboard([
        { memberId: "m-1", totalPoints: 10, lastLogAt: "fecha-invalida" },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      rankWeeklyLeaderboard([
        { memberId: "m-1", totalPoints: -5, lastLogAt: null },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      rankWeeklyLeaderboard([
        { memberId: "m-1", totalPoints: 12.3, lastLogAt: null },
      ]),
    ).toThrow(RangeError);
  });
});

describe("pointsToXp y calculateMemberProgress", () => {
  it("convierte puntos a XP con razón 1:1", () => {
    expect(pointsToXp(0)).toBe(0);
    expect(pointsToXp(45)).toBe(45);
  });

  it("calcula el progreso inicial para 0 XP", () => {
    expect(calculateMemberProgress(0)).toEqual({
      totalXp: 0,
      level: 1,
      currentLevelXp: 0,
      xpForNextLevel: 100,
      xpToNextLevel: 100,
      progressPercentage: 0,
    });
  });

  it("calcula correctamente las fronteras exactas de nivel (99, 100 y 250 XP)", () => {
    expect(calculateMemberProgress(99)).toEqual({
      totalXp: 99,
      level: 1,
      currentLevelXp: 99,
      xpForNextLevel: 100,
      xpToNextLevel: 1,
      progressPercentage: 99,
    });

    expect(calculateMemberProgress(100)).toEqual({
      totalXp: 100,
      level: 2,
      currentLevelXp: 0,
      xpForNextLevel: 100,
      xpToNextLevel: 100,
      progressPercentage: 0,
    });

    expect(calculateMemberProgress(250)).toEqual({
      totalXp: 250,
      level: 3,
      currentLevelXp: 50,
      xpForNextLevel: 100,
      xpToNextLevel: 50,
      progressPercentage: 50,
    });
  });

  it("evita imprecisión IEEE-754 en progressPercentage (29, 57, 58, 129, 157 y 158 XP)", () => {
    expect(calculateMemberProgress(29).progressPercentage).toBe(29);
    expect(calculateMemberProgress(57).progressPercentage).toBe(57);
    expect(calculateMemberProgress(58).progressPercentage).toBe(58);
    expect(calculateMemberProgress(129)).toMatchObject({
      level: 2,
      progressPercentage: 29,
    });
    expect(calculateMemberProgress(157)).toMatchObject({
      level: 2,
      progressPercentage: 57,
    });
    expect(calculateMemberProgress(158)).toMatchObject({
      level: 2,
      progressPercentage: 58,
    });
  });

  it("lanza RangeError en entradas negativas, no enteras o xpPerLevel <= 0", () => {
    expect(() => pointsToXp(-1)).toThrow(RangeError);
    expect(() => pointsToXp(3.5)).toThrow(RangeError);
    expect(() => calculateMemberProgress(-10)).toThrow(RangeError);
    expect(() => calculateMemberProgress(10.5)).toThrow(RangeError);
    expect(() => calculateMemberProgress(50, 0)).toThrow(RangeError);
    expect(() => calculateMemberProgress(50, -100)).toThrow(RangeError);
    expect(() => calculateMemberProgress(50, 50.5)).toThrow(RangeError);
  });
});
