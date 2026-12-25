export const TASK_CATEGORIES = [
  "Cocina",
  "Limpieza",
  "Compras",
  "Otros",
] as const;

export const COMPANION_AFFINITIES = ["Cocina", "Limpieza", "Compras"] as const;

export const DEFAULT_COMPANION_BONUS_RATE = 0.2;
export const DEFAULT_COMPOUND_CLOSURE_BONUS_RATE = 0.25;
export const POINTS_TO_XP_RATIO = 1;
export const XP_PER_LEVEL = 100;

export type TaskCategory = (typeof TASK_CATEGORIES)[number];
export type CompanionAffinity = (typeof COMPANION_AFFINITIES)[number];

export interface CalculateTaskPointsInput {
  basePoints: number;
  taskCategory: TaskCategory;
  companionAffinity?: CompanionAffinity | null;
  bonusRate?: number;
}

export interface TaskPointsResult {
  basePoints: number;
  appliedBonusRate: number;
  bonusApplied: boolean;
  bonusPoints: number;
  pointsEarned: number;
  coinsEarned: number;
}

export interface CompoundMissionItemInput {
  completedBy: string | null;
}

export interface CompoundMissionProgressInput {
  basePoints: number;
  items: ReadonlyArray<CompoundMissionItemInput>;
  closureBonusRate?: number;
}

export interface CompoundMissionPayout {
  memberId: string;
  bonusPoints: number;
}

export interface CompoundMissionProgressResult {
  totalItems: number;
  completedItems: number;
  percentage: number;
  isCompleted: boolean;
  itemBasePoints: number;
  contributorIds: string[];
  closureBonusTotal: number;
  bonusPerContributor: number;
  payouts: CompoundMissionPayout[];
}

export interface WeeklyLeaderboardEntryInput {
  memberId: string;
  totalPoints: number;
  lastLogAt: string | null;
}

export interface RankedLeaderboardEntry extends WeeklyLeaderboardEntryInput {
  rank: number;
}

export interface MemberProgress {
  totalXp: number;
  level: number;
  currentLevelXp: number;
  xpForNextLevel: number;
  xpToNextLevel: number;
  progressPercentage: number;
}

function assertNonNegativeInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a non-negative integer`);
  }
}

function assertPositiveInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${fieldName} must be a positive integer`);
  }
}

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a non-negative finite number`);
  }
}

function assertNonEmptyString(value: string, fieldName: string): void {
  if (value.length === 0) {
    throw new RangeError(`${fieldName} must be a non-empty string`);
  }
}

export function calculateTaskPoints({
  basePoints,
  taskCategory,
  companionAffinity,
  bonusRate = DEFAULT_COMPANION_BONUS_RATE,
}: CalculateTaskPointsInput): TaskPointsResult {
  assertNonNegativeInteger(basePoints, "basePoints");
  assertNonNegativeFinite(bonusRate, "bonusRate");

  // "Otros" nunca activa bono aunque se reciba un valor forzado en tiempo de ejecución.
  const bonusApplied =
    companionAffinity != null &&
    taskCategory !== "Otros" &&
    companionAffinity === taskCategory;

  const appliedBonusRate = bonusApplied ? bonusRate : 0;
  const pointsEarned = Math.round(basePoints * (1 + appliedBonusRate));
  const bonusPoints = pointsEarned - basePoints;
  const coinsEarned = pointsEarned;

  return {
    basePoints,
    appliedBonusRate,
    bonusApplied,
    bonusPoints,
    pointsEarned,
    coinsEarned,
  };
}

export function calculateCompoundMissionProgress({
  basePoints,
  items,
  closureBonusRate = DEFAULT_COMPOUND_CLOSURE_BONUS_RATE,
}: CompoundMissionProgressInput): CompoundMissionProgressResult {
  assertNonNegativeInteger(basePoints, "basePoints");
  assertNonNegativeFinite(closureBonusRate, "closureBonusRate");

  const totalItems = items.length;
  let completedItems = 0;
  const uniqueContributors = new Set<string>();

  for (const item of items) {
    if (item.completedBy !== null) {
      assertNonEmptyString(item.completedBy, "completedBy");
      completedItems += 1;
      uniqueContributors.add(item.completedBy);
    }
  }

  const contributorIds = Array.from(uniqueContributors);
  // Multiplicar antes de dividir evita imprecisión IEEE-754 (p. ej. 23/40).
  const percentage =
    totalItems === 0 ? 0 : Math.round((completedItems * 100) / totalItems);
  const isCompleted = totalItems > 0 && completedItems === totalItems;
  const itemBasePoints =
    basePoints === 0 || totalItems === 0
      ? 0
      : Math.max(1, Math.round(basePoints / totalItems));

  if (!isCompleted) {
    return {
      totalItems,
      completedItems,
      percentage,
      isCompleted,
      itemBasePoints,
      contributorIds,
      closureBonusTotal: 0,
      bonusPerContributor: 0,
      payouts: [],
    };
  }

  const closureBonusTotal = Math.round(basePoints * closureBonusRate);
  const bonusPerContributor = Math.round(
    closureBonusTotal / contributorIds.length,
  );
  const payouts = contributorIds.map((memberId) => ({
    memberId,
    bonusPoints: bonusPerContributor,
  }));

  return {
    totalItems,
    completedItems,
    percentage,
    isCompleted,
    itemBasePoints,
    contributorIds,
    closureBonusTotal,
    bonusPerContributor,
    payouts,
  };
}

export function rankWeeklyLeaderboard(
  entries: ReadonlyArray<WeeklyLeaderboardEntryInput>,
): RankedLeaderboardEntry[] {
  const prepared = entries.map((entry) => {
    assertNonEmptyString(entry.memberId, "memberId");
    assertNonNegativeInteger(entry.totalPoints, "totalPoints");

    let parsedTimestamp: number | null = null;
    if (entry.lastLogAt !== null) {
      const parsed = Date.parse(entry.lastLogAt);
      if (Number.isNaN(parsed)) {
        throw new RangeError(`Invalid lastLogAt timestamp: ${entry.lastLogAt}`);
      }
      parsedTimestamp = parsed;
    }

    return { entry, parsedTimestamp };
  });

  prepared.sort((a, b) => {
    if (b.entry.totalPoints !== a.entry.totalPoints) {
      return b.entry.totalPoints - a.entry.totalPoints;
    }

    if (a.parsedTimestamp !== null && b.parsedTimestamp === null) {
      return -1;
    }
    if (a.parsedTimestamp === null && b.parsedTimestamp !== null) {
      return 1;
    }
    if (
      a.parsedTimestamp !== null &&
      b.parsedTimestamp !== null &&
      a.parsedTimestamp !== b.parsedTimestamp
    ) {
      return a.parsedTimestamp - b.parsedTimestamp;
    }

    // Locale fijo para garantizar desempate idéntico entre navegador y Node.
    return a.entry.memberId.localeCompare(b.entry.memberId, "en");
  });

  return prepared.map(({ entry }, index) => ({
    memberId: entry.memberId,
    totalPoints: entry.totalPoints,
    lastLogAt: entry.lastLogAt,
    rank: index + 1,
  }));
}

export function pointsToXp(points: number): number {
  assertNonNegativeInteger(points, "points");
  return points * POINTS_TO_XP_RATIO;
}

export function calculateMemberProgress(
  totalXp: number,
  xpPerLevel: number = XP_PER_LEVEL,
): MemberProgress {
  assertNonNegativeInteger(totalXp, "totalXp");
  assertPositiveInteger(xpPerLevel, "xpPerLevel");

  const currentLevelXp = totalXp % xpPerLevel;
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const xpToNextLevel = xpPerLevel - currentLevelXp;
  // Multiplicar antes de dividir evita imprecisión IEEE-754 (p. ej. 29/100, 57/100).
  const progressPercentage = Math.floor((currentLevelXp * 100) / xpPerLevel);

  return {
    totalXp,
    level,
    currentLevelXp,
    xpForNextLevel: xpPerLevel,
    xpToNextLevel,
    progressPercentage,
  };
}
