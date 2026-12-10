"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { PageHeader } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  AnimatedProgressBar,
  FeedbackBanner,
  EASE_SMOOTH,
} from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { Upload, ArrowRight, ArrowLeft, CheckCircle2, Camera } from "lucide-react";

interface BranchOption {
  id: string;
  code: string;
  name: string;
  city: string | null;
}

const CATEGORIES = [
  "GOLD",
  "JEWELRY",
  "MOBILE_PHONE",
  "LAPTOP",
  "ELECTRONICS",
  "CAMERA",
  "WATCH",
  "VEHICLE",
  "COMPUTER",
  "HOUSEHOLD",
  "OTHER",
];

const CONDITIONS = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"];
const REQUIRED_ANGLES = [
  { key: "FRONT", label: "Foto Depan *", required: true },
  { key: "BACK", label: "Foto Belakang *", required: true },
  { key: "LEFT", label: "Foto Sisi Kiri *", required: true },
  { key: "RIGHT", label: "Foto Sisi Kanan *", required: true },
  { key: "SERIAL_NUMBER", label: "Nomor Seri / IMEI (Opsional)", required: false },
];

export default function NewPawnApplicationPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [branchId, setBranchId] = useState("");
  const [durationDays, setDurationDays] = useState(30);
  const [notes, setNotes] = useState("");

  const [item, setItem] = useState({
    category: "LAPTOP",
    name: "",
    brand: "",
    model: "",
    serialNumber: "",
    imei: "",
    year: new Date().getFullYear(),
    condition: "GOOD",
    conditionDescription: "",
  });

  const [photoFiles, setPhotoFiles] = useState<Record<string, File | null>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stepMsg, setStepMsg] = useState<string | null>(null);

  const fetchBranches = useCallback(async () => {
    const res = await fetch("/api/v1/branches", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    const list: BranchOption[] = data?.branches ?? [];
    if (list[0]) setBranchId((cur) => cur || list[0].id);
    return list;
  }, []);

  const { data: branchesData } = useAsyncData(fetchBranches, []);
  const branches = branchesData ?? [];

  const handleFilePick = (key: string, file: File | null) => {
    setPhotoFiles((prev) => ({ ...prev, [key]: file }));
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviews((prev) => ({ ...prev, [key]: url }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!item.name.trim()) {
      setError("Nama barang wajib diisi.");
      setStep(2);
      return;
    }

    const missingAngles = ["FRONT", "BACK", "LEFT", "RIGHT"].filter(
      (k) => !photoFiles[k]
    );
    if (missingAngles.length > 0) {
      setError(`Harap unggah 4 foto wajib: ${missingAngles.join(", ")}`);
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      setStepMsg("1/4 Membuat draft pengajuan...");
      const createRes = await fetch("/api/v1/pawn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          branchId: branchId || undefined,
          requestedDurationDays: Number(durationDays),
          notes: notes || undefined,
        }),
      });
      const createData = await createRes.json();
      if (!createRes.ok) throw new Error(createData.message || "Gagal membuat draft");
      const applicationId: string = createData.application.id;

      setStepMsg("2/4 Menyimpan data barang jaminan...");
      const itemRes = await fetch(`/api/v1/pawn/${applicationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "addItem",
          category: item.category,
          name: item.name,
          brand: item.brand || undefined,
          model: item.model || undefined,
          serialNumber: item.serialNumber || undefined,
          imei: item.imei || undefined,
          year: item.year ? Number(item.year) : undefined,
          condition: item.condition,
          conditionDescription: item.conditionDescription || undefined,
        }),
      });
      const itemData = await itemRes.json();
      if (!itemRes.ok) throw new Error(itemData.message || "Gagal menyimpan barang");
      const itemId: string = itemData.item.id;

      setStepMsg("3/4 Mengunggah foto & verifikasi integritas SHA-256...");
      for (const angle of REQUIRED_ANGLES) {
        const file = photoFiles[angle.key];
        if (!file) continue;
        const fd = new FormData();
        fd.append("itemId", itemId);
        fd.append("type", angle.key);
        fd.append("file", file);

        const photoRes = await fetch("/api/v1/pawn/photos", {
          method: "POST",
          credentials: "include",
          body: fd,
        });
        const photoData = await photoRes.json();
        if (!photoRes.ok) {
          throw new Error(photoData.message || `Gagal mengunggah foto ${angle.key}`);
        }
      }

      setStepMsg("4/4 Mengirim pengajuan ke cabang...");
      const submitRes = await fetch(`/api/v1/pawn/${applicationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "submit" }),
      });
      const submitData = await submitRes.json();
      if (!submitRes.ok) throw new Error(submitData.message || "Gagal mengirim pengajuan");

      router.push(`/dashboard/applications/${applicationId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pengajuan gagal diproses");
    } finally {
      setSubmitting(false);
      setStepMsg(null);
    }
  };

  return (
    <PageTransition className="space-y-5 max-w-3xl mx-auto">
      <PageHeader
        title="Ajukan Gadai Baru"
        description="Nilai taksiran, Qardh, dan Ujrah dihitung resmi oleh Penilai & server berdasarkan tarif syariah aktif."
      />

      {/* Mobile-First Visual Stepper */}
      <AnimatedCard hoverLift={false} className="p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold">
          {[
            { num: 1, label: "Cabang & Tenor" },
            { num: 2, label: "Data Barang" },
            { num: 3, label: "Foto 4 Sisi" },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num as 1 | 2 | 3)}
              className={`flex items-center gap-1.5 ${
                step >= s.num ? "text-[#075985]" : "text-slate-400"
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                  step > s.num
                    ? "bg-[#22C55E] text-white"
                    : step === s.num
                      ? "bg-[#075985] text-white"
                      : "bg-slate-100 text-slate-400"
                }`}
              >
                {step > s.num ? "✓" : s.num}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
          ))}
        </div>
        <AnimatedProgressBar percent={(step / 3) * 100} heightClass="h-2" />
      </AnimatedCard>

      <FeedbackBanner message={error} type="error" onClose={() => setError(null)} />
      <FeedbackBanner message={stepMsg} type="info" />

      <form onSubmit={handleSubmit}>
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.24, ease: EASE_SMOOTH }}
            >
              <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-5">
                <h2 className="text-base font-bold text-slate-900">
                  1. Pilih Cabang &amp; Tenor Gadai
                </h2>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Cabang Pemroses *
                    </label>
                    <select
                      required
                      value={branchId}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#075985] focus:outline-none"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-2">
                      Pilih Jangka Waktu Gadai *
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {[15, 30, 60, 90, 120].map((days) => (
                        <motion.button
                          key={days}
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          onClick={() => setDurationDays(days)}
                          className={`rounded-xl border py-3 text-sm font-bold transition-colors ${
                            durationDays === days
                              ? "border-[#075985] bg-[#075985] text-white shadow-sm"
                              : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-[#0EA5A4]"
                          }`}
                        >
                          {days} Hari
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Catatan Tambahan
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Catatan untuk petugas cabang (opsional)"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#075985] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#075985] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0C4A6E]"
                  >
                    Lanjut Data Barang
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                </div>
              </AnimatedCard>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.24, ease: EASE_SMOOTH }}
            >
              <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-5">
                <h2 className="text-base font-bold text-slate-900">
                  2. Informasi Barang Jaminan (Marhun)
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
                    <select
                      value={item.category}
                      onChange={(e) => setItem({ ...item, category: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c.replace(/_/g, " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Barang *</label>
                    <input
                      required
                      placeholder="Contoh: MacBook Pro M3 14 inch"
                      value={item.name}
                      onChange={(e) => setItem({ ...item, name: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Merek</label>
                    <input
                      value={item.brand}
                      onChange={(e) => setItem({ ...item, brand: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Model / Tipe</label>
                    <input
                      value={item.model}
                      onChange={(e) => setItem({ ...item, model: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Seri</label>
                    <input
                      value={item.serialNumber}
                      onChange={(e) => setItem({ ...item, serialNumber: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">IMEI (khusus HP)</label>
                    <input
                      value={item.imei}
                      onChange={(e) => setItem({ ...item, imei: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun</label>
                    <input
                      type="number"
                      value={item.year}
                      onChange={(e) => setItem({ ...item, year: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kondisi *</label>
                    <select
                      value={item.condition}
                      onChange={(e) => setItem({ ...item, condition: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    >
                      {CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c.replace(/_/g, " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Deskripsi Kondisi &amp; Kelengkapan
                    </label>
                    <textarea
                      rows={3}
                      value={item.conditionDescription}
                      onChange={(e) => setItem({ ...item, conditionDescription: e.target.value })}
                      placeholder="Sebutkan dus, charger, nota/sertifikat, serta minus fisik jika ada"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Kembali
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#075985] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0C4A6E]"
                  >
                    Lanjut Upload Foto
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                </div>
              </AnimatedCard>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step-3"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.24, ease: EASE_SMOOTH }}
            >
              <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-5">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-xl bg-teal-50 p-2 text-[#0EA5A4]">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      3. Unggah Foto Barang (Minimal 4 Sisi)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Foto depan, belakang, kiri, dan kanan wajib untuk penilaian awal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {REQUIRED_ANGLES.map((angle) => {
                    const previewUrl = previews[angle.key];
                    return (
                      <label
                        key={angle.key}
                        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 cursor-pointer transition-colors ${
                          previewUrl
                            ? "border-[#22C55E] bg-emerald-50/30"
                            : "border-slate-300 bg-[#F8FAFC] hover:border-[#0EA5A4]"
                        }`}
                      >
                        <span className="text-xs font-bold text-slate-700 mb-2">
                          {angle.label}
                        </span>
                        {previewUrl ? (
                          <div className="flex flex-col items-center gap-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={previewUrl}
                              alt={angle.label}
                              className="h-24 w-32 rounded-xl object-cover shadow-xs"
                            />
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Siap diunggah
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-1 py-3 text-slate-400">
                            <Upload className="h-5 w-5" />
                            <span className="text-[11px]">Ketuk untuk pilih foto</span>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleFilePick(angle.key, e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Kembali
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-6 py-2.5 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50"
                  >
                    {submitting ? "Mengirim..." : "Kirim Pengajuan Gadai"}
                  </motion.button>
                </div>
              </AnimatedCard>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </PageTransition>
  );
}
