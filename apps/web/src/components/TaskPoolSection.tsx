import {
  type Member,
  TASK_CATEGORIES,
  type Task,
  type TaskCategory,
} from "@family-quests/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type MemberBalance, useTasks } from "../hooks/useTasks.js";

const CATEGORY_BADGE_CLASSES: Record<TaskCategory, string> = {
  Cocina: "bg-orange-100 text-orange-800",
  Limpieza: "bg-sky-100 text-sky-800",
  Compras: "bg-emerald-100 text-emerald-800",
  Otros: "bg-slate-100 text-slate-700",
};

interface CompletionFeedback {
  taskId: string;
  pointsEarned: number;
  bonusApplied: boolean;
}

function parseStrictBasePoints(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > 1000) {
    return null;
  }
  return value;
}

interface TaskPoolSectionProps {
  apiUrl: string;
  accessToken: string;
  householdId: string;
  currentMember: Member | null;
  onBalanceChange: (memberId: string, balance: MemberBalance) => void;
}

export function TaskPoolSection({
  apiUrl,
  accessToken,
  householdId,
  currentMember,
  onBalanceChange,
}: TaskPoolSectionProps) {
  const {
    tasksQuery,
    pendingTaskIds,
    createTaskMutation,
    updateTaskMutation,
    archiveTaskMutation,
    completeTaskMutation,
  } = useTasks({
    apiUrl,
    accessToken,
    householdId,
    currentMember,
    onBalanceChange,
  });

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TaskCategory>("Cocina");
  const [basePoints, setBasePoints] = useState("10");
  const [formError, setFormError] = useState<string | null>(null);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<TaskCategory>("Cocina");
  const [editBasePoints, setEditBasePoints] = useState("10");

  const [feedback, setFeedback] = useState<CompletionFeedback | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTokenRef = useRef(0);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const clearFeedback = () => {
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedback(null);
  };

  const showFeedback = (next: CompletionFeedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 2500);
  };

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const parsedPoints = parseStrictBasePoints(basePoints);

    if (!trimmedTitle) {
      setFormError("Escribe un nombre para la tarea.");
      return;
    }
    if (parsedPoints === null) {
      setFormError("Los puntos deben ser un número entero entre 1 y 1000.");
      return;
    }

    setFormError(null);
    createTaskMutation.mutate(
      {
        title: trimmedTitle,
        category,
        basePoints: parsedPoints,
      },
      {
        onSuccess: () => {
          setTitle("");
          setBasePoints("10");
        },
        onError: (error) => {
          setFormError(
            error instanceof Error
              ? error.message
              : "No se pudo crear la tarea.",
          );
        },
      },
    );
  };

  const startEditing = (task: Task) => {
    if (pendingTaskIds.has(task.id)) {
      return;
    }
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditCategory(task.category);
    setEditBasePoints(String(task.basePoints));
    setFormError(null);
  };

  const handleSaveEdit = (
    event: FormEvent<HTMLFormElement>,
    taskId: string,
  ) => {
    event.preventDefault();
    const trimmedTitle = editTitle.trim();
    const parsedPoints = parseStrictBasePoints(editBasePoints);

    if (!trimmedTitle || parsedPoints === null) {
      setFormError("Revisa el título y los puntos (entero entre 1 y 1000).");
      return;
    }

    setFormError(null);
    setEditingTaskId(null);
    updateTaskMutation.mutate(
      {
        taskId,
        input: {
          title: trimmedTitle,
          category: editCategory,
          basePoints: parsedPoints,
        },
      },
      {
        onError: (error) => {
          setFormError(
            error instanceof Error
              ? error.message
              : "No se pudo actualizar la tarea.",
          );
        },
      },
    );
  };

  const handleComplete = (task: Task) => {
    if (pendingTaskIds.has(task.id)) {
      return;
    }
    setFormError(null);
    feedbackTokenRef.current += 1;
    const attemptToken = feedbackTokenRef.current;

    showFeedback({
      taskId: task.id,
      pointsEarned: task.basePoints,
      bonusApplied: false,
    });

    completeTaskMutation.mutate(task, {
      onSuccess: (response) => {
        if (feedbackTokenRef.current === attemptToken) {
          showFeedback({
            taskId: task.id,
            pointsEarned: response.points.pointsEarned,
            bonusApplied: response.points.bonusApplied,
          });
        }
      },
      onError: (error) => {
        if (feedbackTokenRef.current === attemptToken) {
          clearFeedback();
        }
        setFormError(
          error instanceof Error
            ? error.message
            : "No se pudo completar la tarea.",
        );
      },
    });
  };

  const handleArchive = (taskId: string) => {
    if (pendingTaskIds.has(taskId)) {
      return;
    }
    setFormError(null);
    if (editingTaskId === taskId) {
      setEditingTaskId(null);
    }
    archiveTaskMutation.mutate(taskId, {
      onError: (error) => {
        setFormError(
          error instanceof Error
            ? error.message
            : "No se pudo archivar la tarea.",
        );
      },
    });
  };

  const tasks = tasksQuery.data ?? [];

  return (
    <div className="rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
      <div aria-live="polite" className="sr-only">
        {feedback
          ? `+${feedback.pointsEarned} pts${feedback.bonusApplied ? " con bono +20%" : ""}`
          : ""}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#1F2937]">
            Tareas del hogar
          </h2>
          <p className="text-sm text-[#4B5563]">
            Toca una tarea para completarla en 1-tap y sumar puntos.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 tabular-nums">
          {tasks.length}
        </span>
      </div>

      <form onSubmit={handleCreate} className="mt-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ej. Lavar los platos"
            maxLength={120}
            aria-label="Título de la tarea"
            className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-6"
          />

          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as TaskCategory)
            }
            aria-label="Categoría de la tarea"
            className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm font-semibold text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-3"
          >
            {TASK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={1}
            max={1000}
            step={1}
            value={basePoints}
            onChange={(event) => setBasePoints(event.target.value)}
            aria-label="Puntos base"
            className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm font-bold text-[#1F2937] tabular-nums focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-3"
          />
        </div>

        <button
          type="submit"
          disabled={createTaskMutation.isPending}
          className="min-h-[44px] w-full cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          Agregar tarea
        </button>
      </form>

      {formError && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {formError}
        </p>
      )}

      {tasksQuery.isLoading && (
        <p className="mt-4 text-sm font-semibold text-[#4B5563]">
          Cargando tareas...
        </p>
      )}

      {tasksQuery.isError && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {tasksQuery.error instanceof Error
            ? tasksQuery.error.message
            : "No se pudieron cargar las tareas."}
        </p>
      )}

      {!tasksQuery.isLoading && !tasksQuery.isError && tasks.length === 0 && (
        <p className="mt-4 rounded-xl bg-[#F7F8FA] p-4 text-sm text-[#4B5563]">
          Aún no hay tareas activas. Crea la primera tarea de tu hogar arriba.
        </p>
      )}

      {tasks.length > 0 && (
        <ul className="mt-4 divide-y-2 divide-[#E5E7EB]">
          {tasks.map((task) => {
            const isEditing = editingTaskId === task.id;
            const isPendingCreate = pendingTaskIds.has(task.id);
            const taskFeedback = feedback?.taskId === task.id ? feedback : null;

            return (
              <li key={task.id} className="py-3 first:pt-0 last:pb-0">
                {isEditing ? (
                  <form
                    onSubmit={(event) => handleSaveEdit(event, task.id)}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        maxLength={120}
                        aria-label="Editar título"
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-6"
                      />
                      <select
                        value={editCategory}
                        onChange={(event) =>
                          setEditCategory(event.target.value as TaskCategory)
                        }
                        aria-label="Editar categoría"
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm font-semibold text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-3"
                      >
                        {TASK_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        step={1}
                        value={editBasePoints}
                        onChange={(event) =>
                          setEditBasePoints(event.target.value)
                        }
                        aria-label="Editar puntos base"
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm font-bold text-[#1F2937] tabular-nums focus:border-[#2E7D00] focus:bg-white focus:outline-none sm:col-span-3"
                      />
                    </div>
                    <div className="flex gap-3">
                      <button
                        type="submit"
                        className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-xs font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(null)}
                        className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-[#1F2937]">
                          {task.title}
                        </p>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${CATEGORY_BADGE_CLASSES[task.category]}`}
                        >
                          {task.category}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#4B5563] tabular-nums">
                        <span>{task.basePoints} pts base</span>
                        {taskFeedback && (
                          <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-[#2E7D00]">
                            +{taskFeedback.pointsEarned} pts
                            {taskFeedback.bonusApplied ? " · bono +20%" : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {task.type === "simple" && (
                        <button
                          type="button"
                          disabled={isPendingCreate}
                          onClick={() => handleComplete(task)}
                          className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-xs font-bold text-white tabular-nums transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                        >
                          +{task.basePoints} pts
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isPendingCreate}
                        onClick={() => startEditing(task)}
                        className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={isPendingCreate}
                        onClick={() => handleArchive(task.id)}
                        className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Archivar
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
