import {
  type CompanionSummary,
  canChangeCompanion,
  type Member,
} from "@family-quests/shared";
import { useState } from "react";
import { EquipCompanionError } from "../api/companions.js";
import { useCompanions } from "../hooks/useCompanions.js";
import { CATEGORY_BADGE_CLASSES } from "../lib/task-view.js";
import { CompanionSprite } from "./CompanionSprite.js";

function formatUtcDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export interface CompanionsSectionProps {
  apiUrl: string;
  accessToken: string;
  currentMember: Member | null;
  onMemberChange: (member: Member) => void;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export function CompanionsSection({
  apiUrl,
  accessToken,
  currentMember,
  onMemberChange,
  fetchImpl,
  now = () => new Date(),
}: CompanionsSectionProps) {
  const [equipError, setEquipError] = useState<string | null>(null);
  const [pendingCompanionId, setPendingCompanionId] = useState<string | null>(
    null,
  );

  const { companionsQuery, spritesBySlug, equipMutation } = useCompanions({
    apiUrl,
    accessToken,
    fetchImpl,
    onMemberChange,
  });

  const currentCompanionId = currentMember?.companionId ?? null;
  const companionChangedAt = currentMember?.companionChangedAt ?? null;
  const currentTime = now();

  const cooldownCheck =
    companionChangedAt !== null
      ? canChangeCompanion({
          currentCompanionId,
          targetCompanionId: "__other__",
          companionChangedAt,
          now: currentTime,
        })
      : null;

  const isWeeklyCooldownActive =
    cooldownCheck !== null && !cooldownCheck.allowed;
  const nextChangeFormatted =
    cooldownCheck !== null
      ? formatUtcDate(cooldownCheck.nextChangeAllowedAt)
      : null;

  const handleEquip = (companion: CompanionSummary) => {
    if (equipMutation.isPending) {
      return;
    }
    setEquipError(null);
    setPendingCompanionId(companion.id);

    equipMutation.mutate(companion.id, {
      onError: (error) => {
        if (
          error instanceof EquipCompanionError &&
          error.status === 409 &&
          error.nextChangeAllowedAt
        ) {
          setEquipError(
            `Ya cambiaste de compañero esta semana. Próximo cambio disponible el ${formatUtcDate(error.nextChangeAllowedAt)} (UTC).`,
          );
          return;
        }
        setEquipError(
          error instanceof Error
            ? error.message
            : "No se pudo equipar el compañero.",
        );
      },
      onSettled: () => {
        setPendingCompanionId(null);
      },
    });
  };

  const companions = companionsQuery.data ?? [];

  return (
    <section
      aria-labelledby="companions-heading"
      className="space-y-4 rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-4 sm:p-6"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="companions-heading"
            className="text-xl font-extrabold tracking-tight text-[#1F2937]"
          >
            Compañeros
          </h2>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-[#5B21B6]">
            1 cambio por semana
          </span>
        </div>
        <p className="text-sm text-[#4B5563]">
          Equipa un compañero para ganar{" "}
          <span className="font-bold text-[#1F2937] tabular-nums">+20%</span>{" "}
          extra en su categoría afín.
        </p>
      </div>

      {isWeeklyCooldownActive && nextChangeFormatted && (
        <p className="rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-4 py-3 text-sm font-semibold text-[#4B5563]">
          Ya usaste tu cambio semanal. Podrás cambiar de compañero el{" "}
          <span className="font-bold text-[#1F2937]">
            {nextChangeFormatted}
          </span>{" "}
          (UTC).
        </p>
      )}

      {equipError && (
        <p
          role="alert"
          className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {equipError}
        </p>
      )}

      {companionsQuery.isLoading && (
        <p className="text-sm font-semibold text-[#4B5563]">
          Cargando compañeros...
        </p>
      )}

      {companionsQuery.isError && (
        <p
          role="alert"
          className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
        >
          {companionsQuery.error instanceof Error
            ? companionsQuery.error.message
            : "No se pudieron cargar los compañeros."}
        </p>
      )}

      {!companionsQuery.isLoading && !companionsQuery.isError && (
        <ul className="divide-y-2 divide-[#E5E7EB]">
          {companions.map((companion) => {
            const isEquipped = currentCompanionId === companion.id;
            const decision = canChangeCompanion({
              currentCompanionId,
              targetCompanionId: companion.id,
              companionChangedAt,
              now: currentTime,
            });
            const isBlocked = !isEquipped && !decision.allowed;
            const isSubmitting = pendingCompanionId === companion.id;
            const bonusPercent = Math.round(companion.bonusRate * 100);
            const categoryClass =
              CATEGORY_BADGE_CLASSES[companion.affinityCategory];

            return (
              <li
                key={companion.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <CompanionSprite
                    slug={companion.slug}
                    name={companion.name}
                    sprite={spritesBySlug[companion.slug]}
                    state="idle"
                    size={72}
                  />

                  <div className="min-w-0 space-y-2">
                    <p className="truncate text-base font-extrabold text-[#1F2937]">
                      {companion.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span
                        className={`rounded-full px-3 py-1 ${categoryClass}`}
                      >
                        {companion.affinityCategory}
                      </span>
                      <span className="rounded-full bg-violet-100 px-3 py-1 text-[#5B21B6] tabular-nums">
                        +{bonusPercent}% pts
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  {isEquipped ? (
                    <button
                      type="button"
                      disabled
                      className="min-h-[44px] rounded-xl border-2 border-[#46A302] bg-emerald-100 px-4 py-2 text-sm font-bold text-[#2E7D00]"
                    >
                      Equipado
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBlocked || equipMutation.isPending}
                      onClick={() => handleEquip(companion)}
                      className={
                        isBlocked
                          ? "min-h-[44px] cursor-not-allowed rounded-xl border-2 border-[#E5E7EB] bg-[#F7F8FA] px-4 py-2 text-sm font-bold text-[#4B5563]"
                          : "min-h-[44px] cursor-pointer rounded-xl border-2 border-[#5B21B6] border-b-4 bg-[#7C3AED] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                      }
                    >
                      {isSubmitting
                        ? "Equipando..."
                        : isBlocked
                          ? "Bloqueado"
                          : "Equipar"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
