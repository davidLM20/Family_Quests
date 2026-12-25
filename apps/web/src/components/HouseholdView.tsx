import type { HouseholdDetailResponse } from "@family-quests/shared";
import { useEffect, useRef, useState } from "react";
import type { MemberBalance } from "../hooks/useTasks.js";
import { TaskPoolSection } from "./TaskPoolSection.js";

interface HouseholdViewProps {
  apiUrl: string;
  accessToken: string;
  detail: HouseholdDetailResponse;
  currentUserId: string;
  onBalanceChange: (memberId: string, balance: MemberBalance) => void;
  onSignOut: () => void;
}

export function HouseholdView({
  apiUrl,
  accessToken,
  detail,
  currentUserId,
  onBalanceChange,
  onSignOut,
}: HouseholdViewProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentMember =
    detail.members.find((member) => member.userId === currentUserId) ?? null;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
    <section className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2937]">
              {detail.household.name}
            </h1>
            <p className="text-sm text-[#4B5563]">
              Comparte este código para invitar a tu familia.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-3 py-2 text-xs font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
          >
            Salir
          </button>
        </header>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7F8FA] p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#4B5563]">
              Código de invitación
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold tracking-widest text-[#1F2937] tabular-nums">
              {detail.household.inviteCode}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyInviteCode()}
            className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-2 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
          >
            {copied ? "Copiado" : "Copiar código"}
          </button>
        </div>
      </div>

      <TaskPoolSection
        apiUrl={apiUrl}
        accessToken={accessToken}
        householdId={detail.household.id}
        currentMember={currentMember}
        onBalanceChange={onBalanceChange}
      />

      <div className="rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[#1F2937]">Integrantes</h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 tabular-nums">
            {detail.members.length}
          </span>
        </div>

        <ul className="mt-4 divide-y-2 divide-[#E5E7EB]">
          {detail.members.map((member) => {
            const isCurrentUser = member.userId === currentUserId;
            return (
              <li
                key={member.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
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
      </div>
    </section>
  );
}
