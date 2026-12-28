import {
  calculateMemberProgress,
  type HouseholdDetailResponse,
  type Member,
  type SpriteAnimationState,
} from "@family-quests/shared";
import { useEffect, useRef, useState } from "react";
import { useSpriteManifest } from "../hooks/useCompanions.js";
import type { MemberBalance } from "../hooks/useTasks.js";
import { CompanionSprite } from "./CompanionSprite.js";
import { CompanionsSection } from "./CompanionsSection.js";
import { TaskPoolSection } from "./TaskPoolSection.js";

const CELEBRATE_DURATION_MS = 1000;

type HouseholdViewTab = "tasks" | "companions";

export interface HouseholdViewProps {
  apiUrl: string;
  accessToken: string;
  detail: HouseholdDetailResponse;
  currentUserId: string;
  onBalanceChange: (memberId: string, balance: MemberBalance) => void;
  onMemberChange?: (member: Member) => void;
  onSignOut: () => void;
  fetchImpl?: typeof fetch;
}

export function HouseholdView({
  apiUrl,
  accessToken,
  detail,
  currentUserId,
  onBalanceChange,
  onMemberChange,
  onSignOut,
  fetchImpl,
}: HouseholdViewProps) {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<HouseholdViewTab>("tasks");
  const [spriteState, setSpriteState] = useState<SpriteAnimationState>("idle");
  const [celebrationCount, setCelebrationCount] = useState(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebrateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentMember =
    detail.members.find((member) => member.userId === currentUserId) ?? null;
  const memberProgress = currentMember
    ? calculateMemberProgress(currentMember.xp)
    : null;
  const equippedCompanion = currentMember?.companion ?? null;
  const spriteManifestQuery = useSpriteManifest(
    fetchImpl,
    equippedCompanion !== null,
  );
  const spritesBySlug = spriteManifestQuery.data ?? {};

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      if (celebrateTimerRef.current !== null) {
        clearTimeout(celebrateTimerRef.current);
      }
    };
  }, []);

  const triggerCompanionCelebration = () => {
    if (!equippedCompanion) {
      return;
    }
    setSpriteState("celebrate");
    setCelebrationCount((count) => count + 1);
    if (celebrateTimerRef.current !== null) {
      clearTimeout(celebrateTimerRef.current);
    }
    celebrateTimerRef.current = setTimeout(() => {
      setSpriteState("idle");
      celebrateTimerRef.current = null;
    }, CELEBRATE_DURATION_MS);
  };

  const handleCopyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(detail.household.inviteCode);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header className="space-y-3 rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {equippedCompanion && (
              <CompanionSprite
                key={
                  spriteState === "celebrate"
                    ? `${equippedCompanion.slug}-celebrate-${celebrationCount}`
                    : `${equippedCompanion.slug}-idle`
                }
                slug={equippedCompanion.slug}
                name={equippedCompanion.name}
                sprite={spritesBySlug[equippedCompanion.slug]}
                state={spriteState}
                size={48}
              />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold tracking-tight text-[#1F2937]">
                {detail.household.name}
              </h1>
              {currentMember && (
                <p className="text-xs font-semibold text-[#4B5563]">
                  {currentMember.displayName}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyInviteCode()}
              className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#1F2937] tabular-nums transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              {copied
                ? "Invitación copiada"
                : `Copiar invitación · ${detail.household.inviteCode}`}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
            >
              Salir
            </button>
          </div>
        </div>

        {currentMember && memberProgress && (
          <div className="space-y-2 border-t-2 border-[#E5E7EB] pt-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
              <span className="rounded-full bg-[#7C3AED] px-3 py-1 text-white">
                Nivel {memberProgress.level}
              </span>
              <span className="rounded-full bg-violet-100 px-3 py-1 text-[#5B21B6]">
                {currentMember.xp} XP
              </span>
              <span className="rounded-full bg-[#FFC800] px-3 py-1 text-[#78350F]">
                {currentMember.coins} monedas
              </span>
              {equippedCompanion && (
                <span className="rounded-full bg-violet-100 px-3 py-1 text-[#5B21B6]">
                  {equippedCompanion.name} ·{" "}
                  {equippedCompanion.affinityCategory} +
                  {Math.round(equippedCompanion.bonusRate * 100)}%
                </span>
              )}
            </div>

            <div
              role="progressbar"
              aria-label={`Progreso de nivel: ${memberProgress.progressPercentage}%`}
              aria-valuenow={memberProgress.progressPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]"
            >
              <div
                className="h-full rounded-full bg-[#7C3AED] transition-all motion-reduce:transition-none"
                style={{ width: `${memberProgress.progressPercentage}%` }}
              />
            </div>
          </div>
        )}
      </header>

      <nav aria-label="Vistas del hogar" className="grid grid-cols-2 gap-3">
        <button
          type="button"
          aria-pressed={activeTab === "tasks"}
          onClick={() => setActiveTab("tasks")}
          className={
            activeTab === "tasks"
              ? "min-h-[44px] cursor-pointer rounded-xl border-2 border-[#46A302] border-b-4 bg-[#2E7D00] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
              : "min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-sm font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
          }
        >
          Tareas
        </button>
        <button
          type="button"
          aria-pressed={activeTab === "companions"}
          onClick={() => setActiveTab("companions")}
          className={
            activeTab === "companions"
              ? "min-h-[44px] cursor-pointer rounded-xl border-2 border-[#5B21B6] border-b-4 bg-[#7C3AED] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
              : "min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-2 text-sm font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
          }
        >
          Compañeros
        </button>
      </nav>

      {activeTab === "tasks" ? (
        <TaskPoolSection
          apiUrl={apiUrl}
          accessToken={accessToken}
          householdId={detail.household.id}
          currentMember={currentMember}
          members={detail.members}
          onBalanceChange={onBalanceChange}
          onTaskCelebration={triggerCompanionCelebration}
          fetchImpl={fetchImpl}
        />
      ) : (
        <CompanionsSection
          apiUrl={apiUrl}
          accessToken={accessToken}
          currentMember={currentMember}
          onMemberChange={(member) => onMemberChange?.(member)}
          fetchImpl={fetchImpl}
        />
      )}

      <section
        aria-labelledby="household-members-heading"
        className="rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-4 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="household-members-heading"
            className="text-base font-extrabold text-[#1F2937]"
          >
            Integrantes
          </h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 tabular-nums">
            {detail.members.length}
          </span>
        </div>

        <ul className="mt-3 divide-y-2 divide-[#E5E7EB]">
          {detail.members.map((member) => {
            const isCurrentUser = member.userId === currentUserId;
            return (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#1F2937]">
                    {member.displayName}
                    {isCurrentUser && (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-[#2E7D00]">
                        Tú
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 text-xs font-bold tabular-nums">
                  <span className="rounded-full bg-violet-100 px-3 py-1 text-[#5B21B6]">
                    {member.xp} XP
                  </span>
                  <span className="rounded-full bg-[#FFC800] px-3 py-1 text-[#78350F]">
                    {member.coins} monedas
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
