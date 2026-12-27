import {
  type CompanionSummary,
  type CompoundMissionProgressResult,
  calculateTaskPoints,
  TASK_CATEGORIES,
  type Task,
  type TaskCategory,
  type TaskItem,
  type TaskPointsResult,
} from "@family-quests/shared";

export const TASK_CATEGORY_FILTERS = ["Todas", ...TASK_CATEGORIES] as const;

export type TaskCategoryFilter = (typeof TASK_CATEGORY_FILTERS)[number];

export const CATEGORY_BADGE_CLASSES: Record<TaskCategory, string> = {
  Cocina: "bg-orange-100 text-orange-800",
  Limpieza: "bg-sky-100 text-sky-800",
  Compras: "bg-emerald-100 text-emerald-800",
  Otros: "bg-slate-100 text-slate-700",
};

export interface CompletionFeedbackModel {
  taskId: string;
  taskTitle: string;
  pointsEarned: number;
  bonusApplied: boolean;
  bonusLabel: string | null;
  companionReaction: string | null;
  ariaAnnouncement: string;
}

export function filterTasksByCategory(
  tasks: ReadonlyArray<Task>,
  filter: TaskCategoryFilter,
): Task[] {
  if (filter === "Todas") {
    return [...tasks];
  }
  return tasks.filter((task) => task.category === filter);
}

export function countTasksByCategory(
  tasks: ReadonlyArray<Task>,
): Record<TaskCategoryFilter, number> {
  const counts: Record<TaskCategoryFilter, number> = {
    Todas: tasks.length,
    Cocina: 0,
    Limpieza: 0,
    Compras: 0,
    Otros: 0,
  };

  for (const task of tasks) {
    counts[task.category] += 1;
  }

  return counts;
}

export function getTaskExpectedPoints(
  task: Pick<Task, "basePoints" | "category">,
  companion?: CompanionSummary | null,
): TaskPointsResult {
  return calculateTaskPoints({
    basePoints: task.basePoints,
    taskCategory: task.category,
    companionAffinity: companion?.affinityCategory ?? null,
    bonusRate: companion?.bonusRate,
  });
}

export function buildCompletionFeedback({
  task,
  points,
  companion,
}: {
  task: Pick<Task, "id" | "title">;
  points: Pick<
    TaskPointsResult,
    "pointsEarned" | "bonusApplied" | "appliedBonusRate"
  >;
  companion?: CompanionSummary | null;
}): CompletionFeedbackModel {
  const hasEffectiveBonus =
    points.bonusApplied &&
    Number.isFinite(points.appliedBonusRate) &&
    points.appliedBonusRate > 0;

  if (!hasEffectiveBonus) {
    return {
      taskId: task.id,
      taskTitle: task.title,
      pointsEarned: points.pointsEarned,
      bonusApplied: false,
      bonusLabel: null,
      companionReaction: null,
      ariaAnnouncement: `${task.title} completada: +${points.pointsEarned} pts.`,
    };
  }

  const bonusPercent = Math.round(points.appliedBonusRate * 100);
  const bonusLabel = companion
    ? `+${bonusPercent}% · ${companion.name}`
    : `Bono +${bonusPercent}%`;
  const companionReaction = companion
    ? `¡${companion.name} celebra tu bono +${bonusPercent}%!`
    : `¡Bono de afinidad +${bonusPercent}% aplicado!`;

  return {
    taskId: task.id,
    taskTitle: task.title,
    pointsEarned: points.pointsEarned,
    bonusApplied: true,
    bonusLabel,
    companionReaction,
    ariaAnnouncement: `${task.title} completada: +${points.pointsEarned} pts (${bonusLabel}). ${companionReaction}`,
  };
}

export function buildCompoundItemFeedback({
  task,
  item,
  points,
  progress,
  currentMemberId,
  companion,
}: {
  task: Pick<Task, "id" | "title">;
  item: Pick<TaskItem, "label">;
  points: Pick<
    TaskPointsResult,
    "pointsEarned" | "bonusApplied" | "appliedBonusRate"
  > | null;
  progress: Pick<
    CompoundMissionProgressResult,
    "isCompleted" | "bonusPerContributor" | "payouts"
  >;
  currentMemberId?: string | null;
  companion?: CompanionSummary | null;
}): CompletionFeedbackModel | null {
  const partialPoints = points?.pointsEarned ?? 0;
  const memberPayout = progress.isCompleted
    ? (progress.payouts.find((p) => p.memberId === currentMemberId)
        ?.bonusPoints ?? progress.bonusPerContributor)
    : 0;
  const totalPoints = partialPoints + memberPayout;

  if (totalPoints <= 0) {
    return null;
  }

  const hasCompanionBonus = Boolean(
    points?.bonusApplied &&
      Number.isFinite(points.appliedBonusRate) &&
      points.appliedBonusRate > 0,
  );
  const bonusPercent =
    hasCompanionBonus && points ? Math.round(points.appliedBonusRate * 100) : 0;

  const badgeParts: string[] = [];
  if (hasCompanionBonus) {
    badgeParts.push(
      companion
        ? `+${bonusPercent}% · ${companion.name}`
        : `Bono +${bonusPercent}%`,
    );
  }
  if (progress.isCompleted && memberPayout > 0) {
    badgeParts.push(`Bono de cierre +${memberPayout} pts`);
  }

  const bonusLabel = badgeParts.length > 0 ? badgeParts.join(" · ") : null;

  const reactionParts: string[] = [];
  if (progress.isCompleted) {
    reactionParts.push(
      memberPayout > 0
        ? `¡Misión completada al 100%! Bono de cierre +${memberPayout} pts.`
        : "¡Misión completada al 100%!",
    );
  }
  if (hasCompanionBonus) {
    reactionParts.push(
      companion
        ? `¡${companion.name} celebra tu bono +${bonusPercent}%!`
        : `¡Bono de afinidad +${bonusPercent}% aplicado!`,
    );
  }

  const companionReaction =
    reactionParts.length > 0 ? reactionParts.join(" ") : null;
  const displayTitle = progress.isCompleted
    ? task.title
    : `${task.title} · ${item.label}`;

  const ariaAnnouncement = [
    `${displayTitle}: +${totalPoints} pts${bonusLabel ? ` (${bonusLabel})` : ""}.`,
    companionReaction,
  ]
    .filter(Boolean)
    .join(" ");

  return {
    taskId: task.id,
    taskTitle: displayTitle,
    pointsEarned: totalPoints,
    bonusApplied: bonusLabel !== null,
    bonusLabel,
    companionReaction,
    ariaAnnouncement,
  };
}
