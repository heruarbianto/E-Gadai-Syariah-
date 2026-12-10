"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import {
  Mail,
  Lock,
  Phone,
  Loader2,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  RefreshCw,
  XCircle,
  User,
  Key,
} from "lucide-react";
import { useRouter } from "next/navigation";

const colors = {
  primary: "#075985",
  secondary: "#0EA5A4",
  success: "#22C55E",
  warning: "#F59E0B",
  bg: "#F8FAFC",
};

const smoothTransition = {
  type: "spring" as const,
  stiffness: 300,
  damping: 30,
};

type ModalState = "none" | "loading" | "success" | "unverified" | "error";

export default function RegisterPage() {
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(false);
  const [modalState, setModalState] = useState<ModalState>("none");
  const [resendStatus, setResendStatus] = useState<
    "idle" | "success" | "error" | "limit"
  >("idle");
  const [resendMessage, setResendMessage] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [initialRetryAfter, setInitialRetryAfter] = useState(0);
  const [resendLoading, setResendLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMessage) setErrorMessage("");
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[name];
        return newErrors;
      });
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, "");
    val = val.replace(/^0+/, "");
    setFormData((prev) => ({ ...prev, phone: val }));
    if (fieldErrors.phone) {
      setFieldErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.phone;
        return newErrors;
      });
    }
  };

  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!formData.fullName.trim()) {
      errors.fullName = "Nama lengkap wajib diisi";
    } else if (formData.fullName.trim().length < 3) {
      errors.fullName = "Nama lengkap minimal 3 karakter";
    }

    if (!formData.email.trim()) {
      errors.email = "Email wajib diisi";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = "Format email tidak valid";
    }

    if (!formData.phone) {
      errors.phone = "Nomor telepon wajib diisi";
    } else if (formData.phone.length < 9 || formData.phone.length > 13) {
      errors.phone = "Nomor telepon tidak valid";
    }

    if (!formData.password) {
      errors.password = "Kata sandi wajib diisi";
    } else if (formData.password.length < 12) {
      errors.password = "Kata sandi minimal 12 karakter";
    } else if (formData.password.length > 128) {
      errors.password = "Kata sandi maksimal 128 karakter";
    }

    if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = "Konfirmasi kata sandi tidak cocok";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (isLoading) return;

    if (!validateForm()) return;

    setIsLoading(true);
    setErrorMessage("");
    setModalState("loading");

    try {
      const payload = {
        fullName: formData.fullName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: `+62${formData.phone}`,
        password: formData.password,
      };

      const response = await fetch(process.env.NEXT_PUBLIC_REGISTER_URL!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorMessage(
          result?.message || "Registrasi gagal. Silakan periksa kembali data Anda.",
        );
        const errors = Object.fromEntries(
          Object.entries(result?.errors ?? {}).map(([field, messages]) => [
            field,
            Array.isArray(messages) ? messages[0] : String(messages),
          ]),
        );
        setFieldErrors(errors);
        setModalState("error");
        return;
      }

      if (response.status === 201 || response.status === 202) {
        setModalState("success");
        return;
      }
    } catch (error) {
      console.error("API Error:", error);
      setErrorMessage("Tidak dapat terhubung ke server. Silakan coba lagi.");
      setModalState("error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendLoading) return;
    setResendLoading(true);
    setResendStatus("idle");
    setResendMessage("");
    setRetryAfter(0);

    try {
      const response = await fetch(process.env.NEXT_PUBLIC_RESEND_VERIFICATION_URL!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email }),
      });

      const result = await response.json().catch(() => null);

      if (response.status === 429 || result?.code === "RATE_LIMITED") {
        const retryAfterHeader = response.headers.get("Retry-After");
        const retryAfterSeconds = retryAfterHeader
          ? Math.max(0, Number(retryAfterHeader) || 0)
          : 0;
        setResendStatus("limit");
        setResendMessage(result?.message ?? "Terlalu banyak permintaan. Silakan coba lagi nanti.");
        setInitialRetryAfter(retryAfterSeconds);
        setRetryAfter(retryAfterSeconds);
        return;
      }

      if (!response.ok) {
        setResendStatus("error");
        setResendMessage(result?.message ?? "Gagal mengirim ulang email verifikasi. Silakan coba lagi.");
        return;
      }

      setResendStatus("success");
      setResendMessage(result?.message ?? "Permintaan pengiriman ulang email verifikasi berhasil diproses.");
    } catch {
      setResendStatus("error");
      setResendMessage("Tidak dapat terhubung ke server. Periksa koneksi internet dan coba lagi.");
    } finally {
      setResendLoading(false);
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

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = window.setInterval(() => {
      setRetryAfter((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAfter > 0]);

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 selection:bg-[#0EA5A4]/30"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none flex justify-center items-center">
        <div className="w-[600px] h-[600px] bg-[#0EA5A4] rounded-full blur-[120px] opacity-10 -translate-y-1/3 translate-x-1/4" />
        <div className="w-[500px] h-[500px] bg-[#075985] rounded-full blur-[100px] opacity-5 translate-y-1/3 -translate-x-1/3" />
      </div>

      <motion.div
        layout
        transition={smoothTransition}
        className="relative z-10 w-full max-w-[460px] bg-white rounded-[24px] shadow-[0_8px_40px_rgb(7,89,133,0.06)] border border-slate-100 overflow-hidden"
      >
        <div className="p-8">
          <motion.div layout className="mb-8 flex items-center gap-2">
            <div className="h-10 w-10 rounded-xl bg-[#075985] flex items-center justify-center shadow-lg shadow-[#075985]/20">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <span className="text-xl font-bold text-[#075985] tracking-tight">E-Gadai</span>
          </motion.div>

          <motion.div layout className="mb-8">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Mulai Investasi & Gadai</h1>
            <p className="text-sm text-slate-500 mt-2">Buat akun dengan aman untuk menikmati layanan E-Gadai.</p>
          </motion.div>

          <div className="relative">
            <AnimatePresence mode="wait">
              <motion.form
                key="register"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 ml-1">Nama Lengkap</label>
                  <div className="relative group">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-[#0EA5A4] transition-colors" />
                    <input
                      type="text"
                      name="fullName"
                      required
                      value={formData.fullName}
                      onChange={handleChange}
                      placeholder="Nama lengkap sesuai KTP"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/10 focus:border-[#0EA5A4] transition-all placeholder:text-slate-400 text-slate-900"
                    />
                  </div>
                  {fieldErrors.fullName && (
                    <p className="text-[11px] text-red-500 ml-1 mt-1">{fieldErrors.fullName}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 ml-1">Email</label>
                  <div className="relative group">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-[#0EA5A4] transition-colors" />
                    <input
                      type="email"
                      name="email"
                      required
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="nama@email.com"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/10 focus:border-[#0EA5A4] transition-all placeholder:text-slate-400 text-slate-900"
                    />
                  </div>
                  {fieldErrors.email && (
                    <p className="text-[11px] text-red-500 ml-1 mt-1">{fieldErrors.email}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 ml-1">Nomor Telepon</label>
                  <div className="relative flex group">
                    <div className="flex items-center justify-center px-4 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl text-slate-600 font-semibold text-sm group-focus-within:border-[#0EA5A4] group-focus-within:ring-4 group-focus-within:ring-[#0EA5A4]/10 transition-all">
                      +62
                    </div>
                    <input
                      type="tel"
                      name="phone"
                      required
                      value={formData.phone}
                      onChange={handlePhoneChange}
                      placeholder="81234567890"
                      className="w-full pl-3 pr-4 py-3.5 bg-slate-50 border border-l-0 border-slate-200 rounded-r-xl text-sm focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/10 focus:border-[#0EA5A4] transition-all placeholder:text-slate-400 text-slate-900"
                    />
                  </div>
                  {fieldErrors.phone ? (
                    <p className="text-[11px] text-red-500 ml-1 mt-1">{fieldErrors.phone}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500 ml-1 mt-1">Jangan gunakan angka 0 di awal nomor.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 ml-1">Password</label>
                  <div className="relative group">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-[#0EA5A4] transition-colors" />
                    <input
                      type="password"
                      name="password"
                      required
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="••••••••"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/10 focus:border-[#0EA5A4] transition-all placeholder:text-slate-400 text-slate-900"
                    />
                  </div>
                  {fieldErrors.password && (
                    <p className="text-[11px] text-red-500 ml-1 mt-1">{fieldErrors.password}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700 ml-1">Konfirmasi Password</label>
                  <div className="relative group">
                    <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-[#0EA5A4] transition-colors" />
                    <input
                      type="password"
                      name="confirmPassword"
                      required
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      placeholder="••••••••"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/10 focus:border-[#0EA5A4] transition-all placeholder:text-slate-400 text-slate-900"
                    />
                  </div>
                  {fieldErrors.confirmPassword && (
                    <p className="text-[11px] text-red-500 ml-1 mt-1">{fieldErrors.confirmPassword}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="relative w-full flex items-center justify-center py-3.5 px-4 bg-[#075985] hover:bg-[#0EA5A4] text-white rounded-xl text-sm font-medium transition-colors duration-300 focus:outline-none focus:ring-4 focus:ring-[#0EA5A4]/30 disabled:opacity-70 disabled:cursor-not-allowed mt-6 group shadow-md shadow-[#075985]/10"
                >
                  {isLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <>
                      Daftar Sekarang
                      <ArrowRight className="absolute right-4 h-4 w-4 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300" />
                    </>
                  )}
                </button>
              </motion.form>
            </AnimatePresence>
          </div>

          <motion.div layout className="mt-8 text-center">
            <p className="text-sm text-slate-500">
              Sudah memiliki akun?{" "}
              <button
                type="button"
                onClick={() => router.push("/auth/login")}
                className="ml-1.5 font-semibold text-[#075985] hover:text-[#F59E0B] transition-colors"
              >
                Masuk sekarang
              </button>
            </p>
          </motion.div>
        </div>
      </motion.div>

      <AnimatePresence>
        {modalState !== "none" && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
              onClick={() => {
                if (modalState !== "loading" && modalState !== "success") {
                  setModalState("none");
                }
              }}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="relative w-full max-w-sm bg-white rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] border border-slate-100 p-6 text-center overflow-hidden"
            >
              {modalState === "loading" && (
                <div className="flex flex-col items-center py-4">
                  <div className="relative flex items-center justify-center mb-4">
                    <div className="absolute inset-0 rounded-full border-4 border-[#0EA5A4]/20" />
                    <Loader2 className="h-10 w-10 animate-spin text-[#0EA5A4]" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Memproses...</h3>
                  <p className="text-sm text-slate-500 mt-2">Harap tunggu sebentar, kami sedang memverifikasi data Anda.</p>
                </div>
              )}

              {modalState === "error" && (
                <div className="flex flex-col items-center pt-2">
                  <div className="h-14 w-14 bg-red-50 rounded-full flex items-center justify-center mb-4 border border-red-100">
                    <AlertTriangle className="h-7 w-7 text-red-500" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Terjadi Kesalahan</h3>
                  <p className="text-sm text-slate-500 mt-2 leading-relaxed">
                    {errorMessage || "Permintaan gagal diproses. Silakan coba lagi."}
                  </p>
                  <button
                    onClick={() => setModalState("none")}
                    className="w-full mt-6 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition-colors"
                  >
                    Tutup & Coba Lagi
                  </button>
                </div>
              )}

              {modalState === "success" && (
                <div className="flex flex-col items-center pt-2 pb-2">
                  <div className="h-16 w-16 bg-[#0EA5A4]/10 rounded-full flex items-center justify-center mb-5 border border-[#0EA5A4]/20">
                    <Mail className="h-8 w-8 text-[#0EA5A4]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-900">Langkah Terakhir!</h3>
                  <p className="text-sm text-slate-500 mt-3 leading-relaxed px-2">
                    Kami telah mengirimkan instruksi ke email Anda. Silahkan verifikasi untuk mengaktifkan akun E-Gadai Anda.
                  </p>
                  <button
                    onClick={() => {
                      setModalState("none");
                      router.push("/auth/login");
                    }}
                    className="w-full mt-8 py-3 px-4 bg-[#075985] hover:bg-[#0EA5A4] text-white rounded-xl text-sm font-semibold transition-colors"
                  >
                    Kembali ke Login
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style jsx global>{`
        @keyframes modal-enter {
          from { opacity: 0; transform: translateY(12px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes success-pop {
          0% { opacity: 0; transform: scale(0.7); }
          70% { opacity: 1; transform: scale(1.08); }
          100% { transform: scale(1); }
        }
        @keyframes success-ring {
          0% { opacity: 0.8; transform: scale(0.85); }
          100% { opacity: 0; transform: scale(1.35); }
        }
        .animate-modal-enter { animation: modal-enter 240ms ease-out both; }
        .animate-success-pop { animation: success-pop 350ms ease-out both; }
        .animate-success-ring { animation: success-ring 700ms ease-out both; }
        @media (prefers-reduced-motion: reduce) {
          .animate-modal-enter, .animate-success-pop, .animate-success-ring { animation: none !important; }
          * { scroll-behavior: auto !important; }
        }
      `}</style>
    </div>
  );
}