import {
  createHouseholdInputSchema,
  type HouseholdDetailResponse,
  joinHouseholdInputSchema,
} from "@family-quests/shared";
import { type FormEvent, useId, useState } from "react";
import { createHousehold, joinHousehold } from "../api/household.js";

type OnboardingMode = "create" | "join";

interface HouseholdOnboardingProps {
  apiUrl: string;
  accessToken: string;
  onHouseholdReady: (detail: HouseholdDetailResponse) => void;
  onSignOut: () => void;
}

export function HouseholdOnboarding({
  apiUrl,
  accessToken,
  onHouseholdReady,
  onSignOut,
}: HouseholdOnboardingProps) {
  const householdNameId = useId();
  const inviteCodeId = useId();
  const displayNameId = useId();

  const [mode, setMode] = useState<OnboardingMode>("create");
  const [householdName, setHouseholdName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      if (mode === "create") {
        const parsed = createHouseholdInputSchema.safeParse({
          name: householdName,
          displayName,
        });
        if (!parsed.success) {
          setErrorMessage(
            "Revisa el nombre del hogar (mín. 2 caracteres) y tu nombre.",
          );
          return;
        }
        const detail = await createHousehold(apiUrl, accessToken, parsed.data);
        onHouseholdReady(detail);
      } else {
        const parsed = joinHouseholdInputSchema.safeParse({
          inviteCode: inviteCode.toUpperCase(),
          displayName,
        });
        if (!parsed.success) {
          setErrorMessage(
            "Revisa el código de invitación (6 a 16 caracteres) y tu nombre.",
          );
          return;
        }
        const detail = await joinHousehold(apiUrl, accessToken, parsed.data);
        onHouseholdReady(detail);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo completar la operación.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2937]">
            Tu hogar familiar
          </h1>
          <p className="text-sm text-[#4B5563]">
            Crea un hogar nuevo o únete con un código de invitación.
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

      <fieldset
        className="mt-6 grid grid-cols-2 gap-3"
        aria-label="Opciones de hogar"
      >
        <button
          type="button"
          aria-pressed={mode === "create"}
          onClick={() => {
            setMode("create");
            setErrorMessage(null);
          }}
          className={`min-h-[44px] cursor-pointer rounded-xl border-2 border-b-4 px-4 py-2 text-sm font-bold transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
            mode === "create"
              ? "border-[#5B21B6] bg-[#7C3AED] text-white"
              : "border-[#E5E7EB] bg-white text-[#4B5563]"
          }`}
        >
          Crear hogar
        </button>
        <button
          type="button"
          aria-pressed={mode === "join"}
          onClick={() => {
            setMode("join");
            setErrorMessage(null);
          }}
          className={`min-h-[44px] cursor-pointer rounded-xl border-2 border-b-4 px-4 py-2 text-sm font-bold transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
            mode === "join"
              ? "border-[#5B21B6] bg-[#7C3AED] text-white"
              : "border-[#E5E7EB] bg-white text-[#4B5563]"
          }`}
        >
          Unirme
        </button>
      </fieldset>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        {mode === "create" ? (
          <div className="space-y-2">
            <label
              htmlFor={householdNameId}
              className="block text-sm font-semibold text-[#1F2937]"
            >
              Nombre del hogar
            </label>
            <input
              id={householdNameId}
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              placeholder="Ej. Casa López"
              className="min-h-[44px] w-full rounded-xl border-2 border-[#E5E7EB] bg-white px-4 py-2 text-sm text-[#1F2937] outline-none focus:border-[#7C3AED]"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <label
              htmlFor={inviteCodeId}
              className="block text-sm font-semibold text-[#1F2937]"
            >
              Código de invitación
            </label>
            <input
              id={inviteCodeId}
              type="text"
              required
              minLength={6}
              maxLength={16}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="ABCD1234"
              className="min-h-[44px] w-full rounded-xl border-2 border-[#E5E7EB] bg-white px-4 py-2 font-mono text-sm uppercase tracking-wider text-[#1F2937] outline-none focus:border-[#7C3AED]"
            />
          </div>
        )}

        <div className="space-y-2">
          <label
            htmlFor={displayNameId}
            className="block text-sm font-semibold text-[#1F2937]"
          >
            Tu nombre en el hogar
          </label>
          <input
            id={displayNameId}
            type="text"
            required
            minLength={1}
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Ej. Ana"
            className="min-h-[44px] w-full rounded-xl border-2 border-[#E5E7EB] bg-white px-4 py-2 text-sm text-[#1F2937] outline-none focus:border-[#7C3AED]"
          />
        </div>

        <div aria-live="polite">
          {errorMessage && (
            <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800">
              {errorMessage}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] w-full cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-3 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          {submitting
            ? "Guardando..."
            : mode === "create"
              ? "Crear hogar"
              : "Unirme al hogar"}
        </button>
      </form>
    </section>
  );
}
