import {
  type CompanionSummary,
  calculateTaskPoints,
  DEFAULT_COMPANION_BONUS_RATE,
  TASK_CATEGORIES,
  type Task,
  type TaskPointsResult,
} from "@family-quests/shared";

export const TASK_CATEGORY_FILTERS = ["Todas", ...TASK_CATEGORIES] as const;

export type TaskCategoryFilter = (typeof TASK_CATEGORY_FILTERS)[number];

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
  if (!points.bonusApplied) {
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

  const effectiveRate =
    points.appliedBonusRate > 0
      ? points.appliedBonusRate
      : (companion?.bonusRate ?? DEFAULT_COMPANION_BONUS_RATE);
  const bonusPercent = Math.round(effectiveRate * 100);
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
