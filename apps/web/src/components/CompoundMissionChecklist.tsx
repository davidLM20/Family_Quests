import {
  calculateCompoundMissionProgress,
  type Member,
  type Task,
  type TaskCategory,
  type TaskItem,
} from "@family-quests/shared";
import { type FormEvent, useMemo, useState } from "react";

const CATEGORY_BADGE_CLASSES: Record<TaskCategory, string> = {
  Cocina: "bg-orange-100 text-orange-800",
  Limpieza: "bg-sky-100 text-sky-800",
  Compras: "bg-emerald-100 text-emerald-800",
  Otros: "bg-slate-100 text-slate-700",
};

export interface CompoundMissionChecklistProps {
  task: Task;
  members: ReadonlyArray<Member>;
  disabled?: boolean;
  isAddingItem?: boolean;
  isTogglingItem?: boolean;
  defaultExpanded?: boolean;
  onAddItem: (taskId: string, label: string) => void;
  onToggleItem: (task: Task, item: TaskItem, completed: boolean) => void;
}

export function CompoundMissionChecklist({
  task,
  members,
  disabled = false,
  isAddingItem = false,
  isTogglingItem = false,
  defaultExpanded = false,
  onAddItem,
  onToggleItem,
}: CompoundMissionChecklistProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [newItemLabel, setNewItemLabel] = useState("");
  const [itemError, setItemError] = useState<string | null>(null);

  const items = task.items ?? [];
  const progress = useMemo(
    () =>
      calculateCompoundMissionProgress({
        basePoints: task.basePoints,
        items,
      }),
    [task.basePoints, items],
  );

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) {
      map.set(member.id, member.displayName);
    }
    return map;
  }, [members]);

  const handleAddSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newItemLabel.trim();
    if (!trimmed) {
      setItemError("Escribe el nombre del ítem.");
      return;
    }
    setItemError(null);
    onAddItem(task.id, trimmed);
    setNewItemLabel("");
  };

  return (
    <div className="min-w-0 flex-1 rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((prev) => !prev)}
        className="flex min-h-[44px] w-full cursor-pointer flex-col gap-2 px-4 py-3 text-left transition-all hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
      >
        <div className="flex w-full items-center justify-between gap-3">
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-bold text-[#1F2937]">
                {task.title}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${CATEGORY_BADGE_CLASSES[task.category]}`}
              >
                {task.category}
              </span>
            </span>
            <span className="block text-xs font-semibold text-[#4B5563] tabular-nums">
              {progress.totalItems > 0
                ? `${progress.completedItems}/${progress.totalItems} ítems · ~${progress.itemBasePoints} pts/ítem`
                : `${task.basePoints} pts base · sin ítems aún`}
            </span>
          </span>

          <span className="flex shrink-0 items-center gap-2">
            <span className="rounded-xl bg-violet-100 px-3 py-1 text-xs font-extrabold text-[#5B21B6] tabular-nums">
              {progress.percentage}%
            </span>
            <span
              aria-hidden="true"
              className="text-xs font-bold text-[#4B5563]"
            >
              {isExpanded ? "▲" : "▼"}
            </span>
          </span>
        </div>

        <div
          role="progressbar"
          aria-label={`Progreso de ${task.title}: ${progress.percentage}%`}
          aria-valuenow={progress.percentage}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]"
        >
          <div
            className="h-full rounded-full bg-[#58CC02] transition-all motion-reduce:transition-none"
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
      </button>

      {isExpanded && (
        <div className="space-y-3 border-t-2 border-[#E5E7EB] p-4">
          {items.length === 0 ? (
            <p className="text-xs font-semibold text-[#4B5563]">
              Aún no hay ítems en esta misión. Añade el primero abajo.
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const isChecked = item.completedBy !== null;
                const completedByName = item.completedBy
                  ? (memberNameById.get(item.completedBy) ?? "Integrante")
                  : null;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={disabled || isTogglingItem}
                      aria-pressed={isChecked}
                      onClick={() => onToggleItem(task, item, !isChecked)}
                      className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-b-4 px-3 py-2 text-left transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
                        isChecked
                          ? "border-[#1E5400] bg-emerald-50"
                          : "border-[#E5E7EB] bg-[#F7F8FA] hover:bg-white"
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 text-xs font-extrabold ${
                            isChecked
                              ? "border-[#1E5400] bg-[#2E7D00] text-white"
                              : "border-[#9CA3AF] bg-white text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span
                          className={`truncate text-sm font-semibold ${
                            isChecked
                              ? "text-[#4B5563] line-through"
                              : "text-[#1F2937]"
                          }`}
                        >
                          {item.label}
                        </span>
                      </span>

                      {completedByName && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-[#2E7D00]">
                          {completedByName}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={handleAddSubmit} className="space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newItemLabel}
                onChange={(event) => {
                  setNewItemLabel(event.target.value);
                  if (itemError) {
                    setItemError(null);
                  }
                }}
                placeholder="Añadir ítem (ej. Pan)"
                maxLength={120}
                aria-label={`Nuevo ítem para ${task.title}`}
                disabled={disabled || isAddingItem}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={disabled || isAddingItem}
                className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-xs font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
              >
                + Añadir
              </button>
            </div>
            {itemError && (
              <p role="alert" className="text-xs font-semibold text-red-800">
                {itemError}
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
