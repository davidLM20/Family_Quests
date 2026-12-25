import {
  TASK_CATEGORY_FILTERS,
  type TaskCategoryFilter,
} from "../lib/task-view.js";

export interface CategoryFilterBarProps {
  selected: TaskCategoryFilter;
  counts: Record<TaskCategoryFilter, number>;
  onSelect: (filter: TaskCategoryFilter) => void;
}

export function CategoryFilterBar({
  selected,
  counts,
  onSelect,
}: CategoryFilterBarProps) {
  return (
    <fieldset className="m-0 flex flex-wrap items-center gap-2 border-0 p-0">
      <legend className="sr-only">Filtrar tareas por categoría</legend>
      {TASK_CATEGORY_FILTERS.map((filter) => {
        const isSelected = selected === filter;
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(filter)}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border-2 border-b-4 px-3 py-2 text-xs font-bold transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
              isSelected
                ? "border-[#1E5400] bg-[#2E7D00] text-white"
                : "border-[#E5E7EB] bg-white text-[#1F2937] hover:bg-[#F7F8FA]"
            }`}
          >
            <span>{filter}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${
                isSelected
                  ? "bg-[#1E5400] text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {counts[filter]}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
