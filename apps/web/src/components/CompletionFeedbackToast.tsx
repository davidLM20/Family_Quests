import type { CompletionFeedbackModel } from "../lib/task-view.js";

export interface CompletionFeedbackToastProps {
  feedback: CompletionFeedbackModel | null;
  onDismiss: () => void;
}

export function CompletionFeedbackToast({
  feedback,
  onDismiss,
}: CompletionFeedbackToastProps) {
  return (
    <>
      <output aria-live="polite" className="sr-only">
        {feedback?.ariaAnnouncement ?? ""}
      </output>

      {feedback && (
        <div className="pointer-events-none fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md">
          <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border-2 border-[#1E5400] border-b-4 bg-white p-4 text-[#1F2937]">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-extrabold text-[#2E7D00] tabular-nums">
                  +{feedback.pointsEarned} pts
                </span>
                {feedback.bonusApplied && feedback.bonusLabel && (
                  <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-[#5B21B6]">
                    {feedback.bonusLabel}
                  </span>
                )}
              </div>
              <p className="truncate text-sm font-bold text-[#1F2937]">
                {feedback.taskTitle}
              </p>
              {feedback.companionReaction && (
                <p className="text-xs font-semibold text-[#5B21B6]">
                  {feedback.companionReaction}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Cerrar notificación"
              className="min-h-[44px] min-w-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
