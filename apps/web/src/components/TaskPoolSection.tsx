import {
  type Member,
  TASK_CATEGORIES,
  type Task,
  type TaskCategory,
  type TaskItem,
  type TaskType,
} from "@family-quests/shared";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type MemberBalance, useTasks } from "../hooks/useTasks.js";
import {
  buildCompletionFeedback,
  buildCompoundItemFeedback,
  CATEGORY_BADGE_CLASSES,
  type CompletionFeedbackModel,
  countTasksByCategory,
  filterTasksByCategory,
  getTaskExpectedPoints,
  type TaskCategoryFilter,
} from "../lib/task-view.js";
import { CategoryFilterBar } from "./CategoryFilterBar.js";
import { CompletionFeedbackToast } from "./CompletionFeedbackToast.js";
import { CompoundMissionChecklist } from "./CompoundMissionChecklist.js";

const FEEDBACK_DURATION_MS = 2500;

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

export interface TaskPoolSectionProps {
  apiUrl: string;
  accessToken: string;
  householdId: string;
  currentMember: Member | null;
  members?: ReadonlyArray<Member>;
  onBalanceChange: (memberId: string, balance: MemberBalance) => void;
  onTaskCelebration?: () => void;
  fetchImpl?: typeof fetch;
}

export function TaskPoolSection({
  apiUrl,
  accessToken,
  householdId,
  currentMember,
  members,
  onBalanceChange,
  onTaskCelebration,
  fetchImpl,
}: TaskPoolSectionProps) {
  const equippedCompanion = currentMember?.companion ?? null;
  const householdMembers = useMemo(
    () => members ?? (currentMember ? [currentMember] : []),
    [members, currentMember],
  );

  const {
    tasksQuery,
    pendingTaskIds,
    pendingItemIds,
    createTaskMutation,
    updateTaskMutation,
    archiveTaskMutation,
    completeTaskMutation,
    addTaskItemMutation,
    toggleTaskItemMutation,
  } = useTasks({
    apiUrl,
    accessToken,
    householdId,
    currentMember,
    members: householdMembers,
    equippedCompanion,
    fetchImpl,
    onBalanceChange,
  });

  const [selectedCategory, setSelectedCategory] =
    useState<TaskCategoryFilter>("Todas");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TaskCategory>("Cocina");
  const [taskType, setTaskType] = useState<TaskType>("simple");
  const [basePoints, setBasePoints] = useState("10");
  const [draftItemLabel, setDraftItemLabel] = useState("");
  const [draftItems, setDraftItems] = useState<
    Array<{ id: string; label: string }>
  >([]);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<TaskCategory>("Cocina");
  const [editBasePoints, setEditBasePoints] = useState("10");

  const [feedback, setFeedback] = useState<CompletionFeedbackModel | null>(
    null,
  );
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
    feedbackTokenRef.current += 1;
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedback(null);
  };

  const showFeedback = (next: CompletionFeedbackModel) => {
    setFeedback(next);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTokenRef.current += 1;
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, FEEDBACK_DURATION_MS);
  };

  const handleAddDraftItem = () => {
    const trimmed = draftItemLabel.trim();
    if (!trimmed) {
      return;
    }
    if (draftItems.length >= 50) {
      setFormError("Máximo 50 ítems iniciales por misión.");
      return;
    }
    setDraftItems((prev) => [
      ...prev,
      { id: crypto.randomUUID(), label: trimmed },
    ]);
    setDraftItemLabel("");
    setFormError(null);
  };

  const handleDraftItemKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAddDraftItem();
    }
  };

  const handleRemoveDraftItem = (idToRemove: string) => {
    setDraftItems((prev) => prev.filter((item) => item.id !== idToRemove));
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

    const pendingDraft = draftItemLabel.trim();
    const combinedItems =
      taskType === "compound"
        ? [
            ...draftItems.map((item) => item.label),
            ...(pendingDraft ? [pendingDraft] : []),
          ]
        : [];

    if (combinedItems.length > 50) {
      setFormError("Máximo 50 ítems iniciales por misión.");
      return;
    }

    setFormError(null);
    createTaskMutation.mutate(
      {
        title: trimmedTitle,
        category,
        basePoints: parsedPoints,
        type: taskType,
        ...(taskType === "compound" && combinedItems.length > 0
          ? { items: combinedItems.map((label) => ({ label })) }
          : {}),
      },
      {
        onSuccess: () => {
          setTitle("");
          setTaskType("simple");
          setBasePoints("10");
          setDraftItemLabel("");
          setDraftItems([]);
          setIsCreateOpen(false);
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
    if (pendingTaskIds.has(task.id) || task.type !== "simple") {
      return;
    }
    setFormError(null);
    feedbackTokenRef.current += 1;
    const attemptToken = feedbackTokenRef.current;

    const expectedPoints = getTaskExpectedPoints(task, equippedCompanion);
    showFeedback(
      buildCompletionFeedback({
        task,
        points: expectedPoints,
        companion: equippedCompanion,
      }),
    );

    completeTaskMutation.mutate(task, {
      onSuccess: (response) => {
        onTaskCelebration?.();
        if (feedbackTokenRef.current === attemptToken) {
          const companionForFeedback =
            response.member.companion !== undefined
              ? response.member.companion
              : equippedCompanion;
          showFeedback(
            buildCompletionFeedback({
              task,
              points: response.points,
              companion: companionForFeedback,
            }),
          );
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

  const handleAddCompoundItem = (taskId: string, label: string) => {
    if (pendingTaskIds.has(taskId)) {
      return;
    }
    setFormError(null);
    addTaskItemMutation.mutate(
      { taskId, input: { label } },
      {
        onError: (error) => {
          setFormError(
            error instanceof Error
              ? error.message
              : "No se pudo añadir el ítem.",
          );
        },
      },
    );
  };

  const handleToggleCompoundItem = (
    task: Task,
    item: TaskItem,
    completed: boolean,
  ) => {
    if (pendingTaskIds.has(task.id) || pendingItemIds.has(item.id)) {
      return;
    }
    setFormError(null);
    feedbackTokenRef.current += 1;
    const attemptToken = feedbackTokenRef.current;

    toggleTaskItemMutation.mutate(
      { taskId: task.id, itemId: item.id, completed },
      {
        onSuccess: (response) => {
          if (response.progress.isCompleted) {
            onTaskCelebration?.();
          }
          if (feedbackTokenRef.current !== attemptToken) {
            return;
          }
          const companionForFeedback =
            response.member.companion !== undefined
              ? response.member.companion
              : equippedCompanion;
          const nextFeedback = buildCompoundItemFeedback({
            task: response.task,
            item: response.item,
            points: response.points,
            progress: response.progress,
            currentMemberId: response.member.id,
            companion: companionForFeedback,
          });
          if (nextFeedback) {
            showFeedback(nextFeedback);
          }
        },
        onError: (error) => {
          setFormError(
            error instanceof Error
              ? error.message
              : "No se pudo actualizar el ítem.",
          );
        },
      },
    );
  };

  const tasks = tasksQuery.data ?? [];
  const categoryCounts = useMemo(() => countTasksByCategory(tasks), [tasks]);
  const filteredTasks = useMemo(
    () => filterTasksByCategory(tasks, selectedCategory),
    [tasks, selectedCategory],
  );

  return (
    <section
      aria-labelledby="today-tasks-heading"
      className="space-y-4 rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2
              id="today-tasks-heading"
              className="text-xl font-extrabold tracking-tight text-[#1F2937]"
            >
              Tareas de hoy
            </h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 tabular-nums">
              {tasks.length}
            </span>
          </div>
          <p className="text-sm text-[#4B5563]">
            Toca cualquier tarea para completarla en 1-tap.
          </p>
        </div>

        <button
          type="button"
          aria-expanded={isCreateOpen}
          onClick={() => {
            setIsCreateOpen((prev) => !prev);
            setFormError(null);
          }}
          className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          {isCreateOpen ? "Cerrar formulario" : "+ Nueva tarea"}
        </button>
      </div>

      {isCreateOpen && (
        <form
          onSubmit={handleCreate}
          className="space-y-3 border-t-2 border-[#E5E7EB] pt-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={
                taskType === "compound"
                  ? "Ej. Hacer mercado semanal"
                  : "Ej. Lavar los platos"
              }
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

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={taskType}
              onChange={(event) => {
                const nextType = event.target.value as TaskType;
                setTaskType(nextType);
                if (nextType === "simple") {
                  setDraftItems([]);
                  setDraftItemLabel("");
                }
              }}
              aria-label="Tipo de tarea"
              className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-sm font-semibold text-[#1F2937] focus:border-[#2E7D00] focus:bg-white focus:outline-none"
            >
              <option value="simple">Tarea simple (1-tap)</option>
              <option value="compound">Misión compuesta (checklist)</option>
            </select>
          </div>

          {taskType === "compound" && (
            <div className="space-y-3 rounded-xl bg-[#F7F8FA] p-4">
              <p className="text-xs font-bold text-[#4B5563]">
                Ítems iniciales de la misión (opcional)
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={draftItemLabel}
                  onChange={(event) => setDraftItemLabel(event.target.value)}
                  onKeyDown={handleDraftItemKeyDown}
                  placeholder="Ej. Leche"
                  maxLength={120}
                  aria-label="Ítem inicial de la misión"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1F2937] focus:border-[#2E7D00] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddDraftItem}
                  className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-xs font-bold text-[#1F2937] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                >
                  + Añadir ítem
                </button>
              </div>

              {draftItems.length > 0 && (
                <ul className="space-y-2">
                  {draftItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#E5E7EB] bg-white px-3 py-2"
                    >
                      <span className="truncate text-sm font-semibold text-[#1F2937]">
                        {item.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftItem(item.id)}
                        aria-label={`Quitar ${item.label}`}
                        className="min-h-[44px] min-w-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={createTaskMutation.isPending}
              className="min-h-[44px] flex-1 cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              Agregar tarea
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreateOpen(false);
                setFormError(null);
              }}
              className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-sm font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <CategoryFilterBar
        selected={selectedCategory}
        counts={categoryCounts}
        onSelect={setSelectedCategory}
      />

      {formError && (
        <p
          role="alert"
          className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {formError}
        </p>
      )}

      {tasksQuery.isLoading && (
        <p className="text-sm font-semibold text-[#4B5563]">
          Cargando tareas...
        </p>
      )}

      {tasksQuery.isError && (
        <p
          role="alert"
          className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {tasksQuery.error instanceof Error
            ? tasksQuery.error.message
            : "No se pudieron cargar las tareas."}
        </p>
      )}

      {!tasksQuery.isLoading && !tasksQuery.isError && tasks.length === 0 && (
        <div className="space-y-3 rounded-xl bg-[#F7F8FA] p-4">
          <p className="text-sm text-[#4B5563]">
            Aún no hay tareas activas. Crea la primera tarea de tu hogar.
          </p>
        </div>
      )}

      {!tasksQuery.isLoading &&
        !tasksQuery.isError &&
        tasks.length > 0 &&
        filteredTasks.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7F8FA] p-4">
            <p className="text-sm text-[#4B5563]">
              No hay tareas activas en {selectedCategory}.
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory("Todas")}
              className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-xs font-bold text-[#1F2937] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              Ver todas
            </button>
          </div>
        )}

      {filteredTasks.length > 0 && (
        <ul className="space-y-3">
          {filteredTasks.map((task) => {
            const isEditing = editingTaskId === task.id;
            const isPendingCreate = pendingTaskIds.has(task.id);
            const expectedPoints = getTaskExpectedPoints(
              task,
              equippedCompanion,
            );
            const isRecentlyCompleted = feedback?.taskId === task.id;

            return (
              <li key={task.id}>
                {isEditing ? (
                  <form
                    onSubmit={(event) => handleSaveEdit(event, task.id)}
                    className="space-y-3 rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        maxLength={120}
                        aria-label="Editar título"
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1F2937] focus:border-[#2E7D00] focus:outline-none sm:col-span-6"
                      />
                      <select
                        value={editCategory}
                        onChange={(event) =>
                          setEditCategory(event.target.value as TaskCategory)
                        }
                        aria-label="Editar categoría"
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-white px-3 py-2 text-sm font-semibold text-[#1F2937] focus:border-[#2E7D00] focus:outline-none sm:col-span-3"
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
                        className="min-h-[44px] rounded-xl border-2 border-[#E5E7EB] bg-white px-3 py-2 text-sm font-bold text-[#1F2937] tabular-nums focus:border-[#2E7D00] focus:outline-none sm:col-span-3"
                      />
                    </div>
                    <div className="flex flex-wrap gap-3">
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
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    {task.type === "simple" ? (
                      <button
                        type="button"
                        disabled={isPendingCreate}
                        onClick={() => handleComplete(task)}
                        className={`flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-b-4 px-4 py-3 text-left transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
                          isRecentlyCompleted
                            ? "border-[#1E5400] bg-emerald-50"
                            : "border-[#E5E7EB] bg-white hover:bg-[#F7F8FA]"
                        }`}
                      >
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
                            {expectedPoints.bonusApplied
                              ? `${task.basePoints} pts base · afinidad +${Math.round(expectedPoints.appliedBonusRate * 100)}%`
                              : `${task.basePoints} pts base`}
                          </span>
                        </span>

                        <span className="shrink-0 rounded-xl bg-[#2E7D00] px-3 py-2 text-xs font-extrabold text-white tabular-nums">
                          +{expectedPoints.pointsEarned} pts
                        </span>
                      </button>
                    ) : (
                      <CompoundMissionChecklist
                        task={task}
                        members={householdMembers}
                        disabled={isPendingCreate}
                        isAddingItem={addTaskItemMutation.isPending}
                        isTogglingItem={toggleTaskItemMutation.isPending}
                        pendingItemIds={pendingItemIds}
                        onAddItem={handleAddCompoundItem}
                        onToggleItem={handleToggleCompoundItem}
                      />
                    )}

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isPendingCreate}
                        onClick={() => startEditing(task)}
                        aria-label={`Editar ${task.title}`}
                        className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={isPendingCreate}
                        onClick={() => handleArchive(task.id)}
                        aria-label={`Archivar ${task.title}`}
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

      <CompletionFeedbackToast feedback={feedback} onDismiss={clearFeedback} />
    </section>
  );
}
