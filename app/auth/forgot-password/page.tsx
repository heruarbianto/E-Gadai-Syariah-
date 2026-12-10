"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Mail,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

const colors = {
  primary: "#075985",
  secondary: "#0EA5A4",
  success: "#22C55E",
  warning: "#F59E0B",
  bg: "#F8FAFC",
};

type ForgotPasswordStatus = "idle" | "success" | "error" | "limit";

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<ForgotPasswordStatus>("idle");
  const [message, setMessage] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (isLoading || retryAfter > 0) return;

    const emailValue = email.trim().toLowerCase();

    if (!emailValue) {
      setStatus("error");
      setMessage("Silakan masukkan alamat email Anda.");
      return;
    }

    setIsLoading(true);
    setStatus("idle");
    setMessage("");

    try {
      const response = await fetch(process.env.NEXT_PUBLIC_FORGOT_PASSWORD_URL!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailValue }),
      });

      const result = await response.json().catch(() => null);

      if (response.status === 429 || result?.code === "RATE_LIMITED") {
        const retryAfterHeader = response.headers.get("Retry-After");
        const retryAfterSeconds = retryAfterHeader
          ? Math.max(0, Number(retryAfterHeader) || 0)
          : 0;
        setStatus("limit");
        setMessage("Terlalu banyak permintaan. Silakan coba lagi nanti.");
        setRetryAfter(retryAfterSeconds);
        return;
      }

      if (!response.ok) {
        setStatus("error");
        setMessage(result?.message || "Permintaan belum dapat diproses. Silakan coba lagi.");
        return;
      }

      setStatus("success");
      setMessage(
        "Jika email Anda terdaftar, Anda akan menerima email berisi tautan untuk mengatur ulang kata sandi. Silakan periksa kotak masuk atau folder spam.",
      );
    } catch (error) {
      console.error("Forgot password error:", error);
      setStatus("error");
      setMessage("Tidak dapat terhubung ke server. Silakan coba lagi.");
    } finally {
      setIsLoading(false);
    }
  };

  function formatCountdown(seconds: number) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    if (hours > 0) return `${hours} jam ${minutes} menit ${remainingSeconds} detik`;
    if (minutes > 0) return `${minutes} menit ${remainingSeconds} detik`;
    return `${remainingSeconds} detik`;
  }

  const getStatusConfig = () => {
    switch (status) {
      case "success":
        return { icon: CheckCircle2, bg: "bg-emerald-50", color: "text-emerald-600", border: "border-emerald-200", title: "Periksa Email Anda" };
      case "error":
        return { icon: AlertCircle, bg: "bg-red-50", color: "text-red-600", border: "border-red-200", title: "Permintaan Gagal" };
      case "limit":
        return { icon: Clock, bg: "bg-amber-50", color: "text-amber-600", border: "border-amber-200", title: "Terlalu Banyak Permintaan" };
      default:
        return { icon: Mail, bg: "bg-[#075985]/10", color: "text-[#075985]", border: "border-slate-200", title: "Lupa Password?" };
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8FAFC] px-4 py-10 sm:px-6">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#075985]/5 blur-3xl" />
        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-[#F59E0B]/10 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative z-10 w-full max-w-md"
      >
        <button
          type="button"
          onClick={() => router.replace("/auth/login")}
          className="mb-6 inline-flex items-center gap-2 rounded-lg text-sm font-medium text-slate-600 transition hover:text-[#075985]"
        >
          <ArrowLeft size={18} />
          Kembali ke Login
        </button>

        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
          <div className="relative overflow-hidden bg-[#075985] px-6 pb-8 pt-9 text-center sm:px-8">
            <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full border border-white/10" />
            <div className="absolute -bottom-14 -left-8 h-36 w-36 rounded-full border border-white/10" />
            <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/20">
              <ShieldCheck size={30} strokeWidth={1.8} />
            </div>

            <h1 className="relative text-2xl font-bold tracking-tight text-white sm:text-3xl">Reset Kata Sandi</h1>
            <p className="relative mx-auto mt-3 max-w-xs text-sm leading-6 text-sky-100">
              Masukkan email yang Anda gunakan saat mendaftar. Kami akan mengirimkan tautan untuk mengatur ulang kata sandi.
            </p>
          </div>

          <div className="px-6 py-8 sm:px-8">
            <div className="mb-6 rounded-xl border border-sky-100 bg-sky-50 p-4">
              <div className="flex items-start gap-3">
                <ShieldCheck size={21} className="mt-0.5 shrink-0 text-[#075985]" />
                <div>
                  <p className="text-sm font-semibold text-[#075985]">Lindungi akun kamu</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Gunakan kata sandi yang kuat dan jangan membagikannya kepada siapa pun.
                  </p>
                </div>
              </div>
            </div>

            {status === "idle" ? (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <div>
                  <label htmlFor="email" className="mb-2 block text-sm font-semibold text-slate-700">
                    Alamat Email
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                      <Mail size={19} />
                    </div>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      disabled={isLoading}
                      className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-11 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#075985] focus:ring-4 focus:ring-[#075985]/10 disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#075985] px-4 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#075985]/10 transition-colors hover:bg-[#0EA5A4] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Mengirim Permintaan...
                    </>
                  ) : (
                    <>
                      <Mail className="h-5 w-5" />
                      Kirim Tautan Reset
                    </>
                  )}
                </button>
              </form>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={status}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  {(() => {
                    const config = getStatusConfig();
                    return (
                      <>
                        <div className={`flex flex-col items-center text-center p-4 rounded-2xl border ${config.border} ${config.bg}`}>
                          <div className={`mb-3 flex h-14 w-14 items-center justify-center rounded-full ${config.bg} text-2xl ${config.color}`}>
                            <config.icon size={28} strokeWidth={2} />
                          </div>
                          <h3 className="text-lg font-bold text-slate-900">{config.title}</h3>
                          <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
                        </div>
                      </>
                    );
                  })()}

                  {status === "limit" && retryAfter > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                      <p className="text-xs font-medium text-slate-500">Kamu bisa mencoba kembali dalam</p>
                      <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#075985] tabular-nums">
                        {formatCountdown(retryAfter)}
                      </p>
                      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-amber-200">
                        <div className="h-full rounded-full bg-amber-500 transition-[width] duration-1000" style={{ width: "0%" }} />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (status === "limit" && retryAfter > 0) return;
                        setStatus("idle");
                        setMessage("");
                      }}
                      disabled={status === "limit" && retryAfter > 0}
                      className="w-full rounded-xl bg-[#075985] px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#0EA5A4] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {status === "limit" && retryAfter > 0
                        ? `Coba lagi dalam ${retryAfter} detik`
                        : status === "success"
                        ? "Mengerti"
                        : "Coba Lagi"}
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}

            <div className="mt-7 border-t border-slate-100 pt-5">
              <p className="text-center text-xs leading-5 text-slate-500">
                <ShieldCheck size={14} className="mr-1 inline-block align-text-bottom" />
                Informasi akun kamu diproses secara aman.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} Gadaikan
        </p>
      </motion.div>
    </main>
  );
}