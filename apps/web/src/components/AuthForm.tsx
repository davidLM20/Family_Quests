import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useId, useState } from "react";

type AuthMode = "login" | "signup";

interface AuthFormProps {
  client: SupabaseClient;
}

export function AuthForm({ client }: AuthFormProps) {
  const emailId = useId();
  const passwordId = useId();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const { error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMessage(error.message);
        }
      } else {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMessage(error.message);
        } else if (!data.session) {
          setInfoMessage(
            "Cuenta creada. Revisa tu correo para confirmar tu acceso.",
          );
        }
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo conectar con el servicio de autenticación.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2937]">
          Family Quests
        </h1>
        <p className="text-sm text-[#4B5563]">
          {mode === "login"
            ? "Inicia sesión para entrar a tu hogar familiar."
            : "Crea una cuenta para organizar tareas en familia."}
        </p>
      </header>

      <fieldset
        className="mt-6 grid grid-cols-2 gap-3"
        aria-label="Modo de acceso"
      >
        <button
          type="button"
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`min-h-[44px] cursor-pointer rounded-xl border-2 border-b-4 px-4 py-2 text-sm font-bold transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
            mode === "login"
              ? "border-[#5B21B6] bg-[#7C3AED] text-white"
              : "border-[#E5E7EB] bg-white text-[#4B5563]"
          }`}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          aria-pressed={mode === "signup"}
          onClick={() => {
            setMode("signup");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`min-h-[44px] cursor-pointer rounded-xl border-2 border-b-4 px-4 py-2 text-sm font-bold transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0 ${
            mode === "signup"
              ? "border-[#5B21B6] bg-[#7C3AED] text-white"
              : "border-[#E5E7EB] bg-white text-[#4B5563]"
          }`}
        >
          Crear cuenta
        </button>
      </fieldset>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <div className="space-y-2">
          <label
            htmlFor={emailId}
            className="block text-sm font-semibold text-[#1F2937]"
          >
            Correo electrónico
          </label>
          <input
            id={emailId}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="familia@ejemplo.com"
            className="min-h-[44px] w-full rounded-xl border-2 border-[#E5E7EB] bg-white px-4 py-2 text-sm text-[#1F2937] outline-none focus:border-[#7C3AED]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor={passwordId}
            className="block text-sm font-semibold text-[#1F2937]"
          >
            Contraseña
          </label>
          <input
            id={passwordId}
            type="password"
            required
            minLength={6}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
            className="min-h-[44px] w-full rounded-xl border-2 border-[#E5E7EB] bg-white px-4 py-2 text-sm text-[#1F2937] outline-none focus:border-[#7C3AED]"
          />
        </div>

        <div aria-live="polite" className="space-y-2">
          {errorMessage && (
            <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800">
              {errorMessage}
            </p>
          )}
          {infoMessage && (
            <p className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-[#2E7D00]">
              {infoMessage}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] w-full cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-3 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          {submitting
            ? "Procesando..."
            : mode === "login"
              ? "Entrar"
              : "Registrarme"}
        </button>
      </form>
    </section>
  );
}
