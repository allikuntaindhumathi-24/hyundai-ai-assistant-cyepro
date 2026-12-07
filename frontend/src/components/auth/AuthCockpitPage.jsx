import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  GitCompareArrows,
  Layers,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { extractApiError, loginUser, registerUser } from "../../services/api";
import ApiStatusPill from "../common/ApiStatusPill";
import BrandMark from "../common/BrandMark";

export default function AuthCockpitPage({
  onAuthSuccess,
  healthState,
  onRetryHealth,
}) {
  const [mode, setMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const isRegister = mode === "register";

  function switchMode(nextMode) {
    setMode(nextMode);
    setErrorMessage("");
    setSuccessMessage("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (!trimmedEmail) {
      setErrorMessage("Please enter your email address.");
      return;
    }

    if (isRegister && trimmedName.length < 2) {
      setErrorMessage("Full name must be at least 2 characters.");
      return;
    }

    if (isRegister && password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    if (!isRegister && !password) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await registerUser({
          full_name: trimmedName,
          email: trimmedEmail,
          password,
        });
        setMode("login");
        setFullName("");
        setPassword("");
        setEmail(trimmedEmail);
        setShowPassword(false);
        setSuccessMessage(
          "Account created successfully. Sign in with your email and password to continue."
        );
        return;
      }

      const authPayload = await loginUser({
        email: trimmedEmail,
        password,
      });
      onAuthSuccess(authPayload);
    } catch (err) {
      setErrorMessage(
        extractApiError(
          err,
          isRegister
            ? "Unable to create account. Please verify your details."
            : "Sign in failed. Please check your credentials."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F3F4F6] lg:grid-cols-12">
      {/* Left Auth Dock (White & Light-Grey Content Panel) */}
      <section className="flex flex-col justify-between bg-white px-6 py-8 sm:px-10 lg:col-span-5 lg:px-12 lg:py-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-3 w-3 rounded-sm bg-[#2563EB]" />
            <span className="font-display text-sm font-extrabold tracking-wide text-[#111827] uppercase">
              Hyundai Copilot
            </span>
          </div>
          <span className="rounded-full bg-[#F3F4F6] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#374151]">
            JWT · ARGON2
          </span>
        </div>

        <div className="mx-auto my-8 w-full max-w-md">
          <div className="grid grid-cols-2 rounded-xl bg-[#F3F4F6] p-1 ring-1 ring-[#E5E7EB]">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                !isRegister
                  ? "bg-[#181B23] text-white shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                isRegister
                  ? "bg-[#181B23] text-white shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="mt-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#111827]">
              {isRegister ? "Provision your workspace" : "Access your cockpit"}
            </h1>
            <p className="mt-1.5 text-sm text-[#6B7280]">
              {isRegister
                ? "Create a personal account for private PDF uploads and brochure chat."
                : "Sign in to explore Hyundai brochures, compare trims, and consult AI."}
            </p>
          </div>

          {successMessage && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#10B981]/30 bg-emerald-50 p-3.5 text-xs font-medium text-[#059669]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/30 bg-red-50 p-3.5 text-xs font-medium text-[#DC2626]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {isRegister && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="block text-xs font-semibold tracking-wide text-[#374151] uppercase"
                >
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Lee"
                    required
                    className="w-full rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] py-2.5 pr-3.5 pl-10 text-sm text-[#111827] outline-none transition-colors focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold tracking-wide text-[#374151] uppercase"
              >
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="advisor@hyundai-copilot.example"
                  required
                  className="w-full rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] py-2.5 pr-3.5 pl-10 text-sm text-[#111827] outline-none transition-colors focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold tracking-wide text-[#374151] uppercase"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegister ? "Minimum 8 characters" : "Enter password"}
                  required
                  className="w-full rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] py-2.5 pr-10 pl-10 text-sm text-[#111827] outline-none transition-colors focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-[#6B7280] hover:text-[#111827]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {isRegister && (
                <p className="mt-1.5 text-[11px] text-[#6B7280]">
                  At least 8 characters. Protected with Argon2id password hashing.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isRegister
                  ? "bg-[#F97316] hover:bg-[#EA580C]"
                  : "bg-[#2563EB] hover:bg-[#1D4ED8]"
              }`}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting
                ? isRegister
                  ? "Creating Account..."
                  : "Authenticating..."
                : isRegister
                  ? "Create Account"
                  : "Sign In to Cockpit"}
            </button>
          </form>
        </div>

        <p className="text-[11px] text-[#6B7280]">
          Independent brochure intelligence workspace · Grounded RAG answers only
        </p>
      </section>

      {/* Right Deep Graphite Information Panel */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-[#0F1117] px-6 py-8 text-white sm:px-10 lg:col-span-7 lg:px-14 lg:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 h-96 w-96 rounded-full bg-[#2563EB]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 left-8 h-80 w-80 rounded-full bg-[#F97316]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(#262B38_1px,transparent_1px)] [background-size:28px_28px] opacity-35"
        />

        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <BrandMark subtitle="Digital Showroom & Brochure Intelligence" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262B38] bg-[#181B23]/90 px-3.5 py-1.5 text-[11px] font-medium text-[#60A5FA] shadow-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-[#F97316]" />
            Verified Page Citations
          </span>
        </div>

        <div className="relative my-auto flex max-w-2xl flex-col justify-center py-10 lg:py-12">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#262B38] bg-[#181B23]/80 px-3 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" />
            <p className="font-mono text-[11px] font-semibold tracking-widest text-[#FB923C] uppercase">
              Automotive Advisory Platform
            </p>
          </div>

          <h2 className="mt-5 font-display text-3xl leading-[1.12] font-extrabold tracking-tight text-white sm:text-4xl lg:text-[2.65rem]">
            Compare trims, specs, and brochures with{" "}
            <span className="bg-linear-to-r from-[#60A5FA] via-[#3B82F6] to-[#FB923C] bg-clip-text text-transparent">
              precision.
            </span>
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
            Query central Hyundai brochures and isolated private PDFs through an
            aspect-balanced RAG pipeline with transparent page references.
          </p>

          <div
            aria-hidden="true"
            className="my-7 h-px w-full bg-linear-to-r from-[#2563EB]/60 via-[#262B38] to-[#F97316]/40"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="group rounded-2xl border border-[#262B38] bg-[#181B23]/85 p-5 backdrop-blur-xs transition-colors hover:border-[#2563EB]/50">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB]/15 text-[#60A5FA] ring-1 ring-[#2563EB]/30">
                <GitCompareArrows className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-sm font-bold text-white">
                Model &amp; Variant Matrices
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                Balanced powertrain, ADAS, comfort &amp; dimension tables
                extracted directly from official documentation.
              </p>
            </div>

            <div className="group rounded-2xl border border-[#262B38] bg-[#181B23]/85 p-5 backdrop-blur-xs transition-colors hover:border-[#F97316]/50">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F97316]/15 text-[#FB923C] ring-1 ring-[#F97316]/30">
                <FileSearch className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-sm font-bold text-white">
                Central + Private Isolation
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                Shared showroom PDFs paired with user-scoped private uploads,
                each tagged with verifiable page citations.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 text-[11px] text-[#9CA3AF]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#262B38] bg-[#181B23]/70 px-3 py-1.5">
              <Layers className="h-3.5 w-3.5 text-[#3B82F6]" />
              Aspect-Balanced Retrieval
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#262B38] bg-[#181B23]/70 px-3 py-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
              Strict Grounded Answers
            </span>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#262B38] bg-[#181B23]/90 px-4 py-3 backdrop-blur-xs">
          <span className="text-xs text-[#9CA3AF]">Backend Service Telemetry</span>
          <ApiStatusPill
            healthState={healthState}
            onRetry={onRetryHealth}
            surface="dark"
          />
        </div>
      </section>
    </div>
  );
}
