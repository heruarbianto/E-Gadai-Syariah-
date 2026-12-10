"use client";

import React, { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  FeedbackBanner,
  SPRING_SMOOTH,
  EASE_SMOOTH,
} from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { Upload, Building2, PhoneCall, UserCircle, ShieldCheck } from "lucide-react";

interface ProfileData {
  fullName: string;
  nik: string;
  birthPlace: string;
  birthDate: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  address: string;
  province: string;
  city: string;
  district: string;
  village: string;
  postalCode: string;
  occupation: string;
  employerName: string;
  monthlyIncome: string;
  isComplete?: boolean;
}

interface KycDoc {
  id: string;
  type: string;
  verificationStatus: string;
  rejectionReason: string | null;
  downloadUrl: string;
}

interface BankAcc {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  isVerified: boolean;
}

interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
}

const EMPTY_PROFILE: ProfileData = {
  fullName: "",
  nik: "",
  birthPlace: "",
  birthDate: "",
  gender: "MALE",
  address: "",
  province: "",
  city: "",
  district: "",
  village: "",
  postalCode: "",
  occupation: "",
  employerName: "",
  monthlyIncome: "",
};

type ProfileTab = "profile" | "kyc" | "bank" | "contact";

export default function ProfileKycPage() {
  const { user, refresh } = useAuth();
  const [activeTab, setActiveTab] = useState<ProfileTab>("profile");
  const [profile, setProfile] = useState<ProfileData>(EMPTY_PROFILE);
  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [bankForm, setBankForm] = useState({ bankName: "", accountNumber: "", accountName: "" });
  const [contactForm, setContactForm] = useState({ name: "", relationship: "", phone: "" });
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    const [profRes, kycRes, bankRes, contactRes] = await Promise.all([
      fetch("/api/v1/profile/me", { credentials: "include" }),
      fetch("/api/v1/kyc", { credentials: "include" }),
      fetch("/api/v1/bank-accounts", { credentials: "include" }),
      fetch("/api/v1/emergency-contacts", { credentials: "include" }),
    ]);

    if (profRes.ok) {
      const p = await profRes.json();
      if (p.data) {
        setProfile({
          fullName: p.data.fullName ?? "",
          nik: p.data.nik ?? "",
          birthPlace: p.data.birthPlace ?? "",
          birthDate: p.data.birthDate ? String(p.data.birthDate).slice(0, 10) : "",
          gender: p.data.gender ?? "MALE",
          address: p.data.address ?? "",
          province: p.data.province ?? "",
          city: p.data.city ?? "",
          district: p.data.district ?? "",
          village: p.data.village ?? "",
          postalCode: p.data.postalCode ?? "",
          occupation: p.data.occupation ?? "",
          employerName: p.data.employerName ?? "",
          monthlyIncome: p.data.monthlyIncome ? String(p.data.monthlyIncome) : "",
          isComplete: p.data.isComplete,
        });
      }
    }

    const kycJson = kycRes.ok ? await kycRes.json() : { documents: [] };
    const bankJson = bankRes.ok ? await bankRes.json() : { bankAccounts: [] };
    const contactJson = contactRes.ok ? await contactRes.json() : { emergencyContacts: [] };

    return {
      kycDocs: (kycJson.documents ?? []) as KycDoc[],
      bankAccounts: (bankJson.bankAccounts ?? []) as BankAcc[],
      contacts: (contactJson.emergencyContacts ?? []) as EmergencyContact[],
    };
  }, []);

  const { data, reload } = useAsyncData(fetchAll, []);
  const kycDocs = data?.kycDocs ?? [];
  const bankAccounts = data?.bankAccounts ?? [];
  const contacts = data?.contacts ?? [];

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fullName: profile.fullName,
          nik: profile.nik,
          birthPlace: profile.birthPlace,
          birthDate: profile.birthDate,
          gender: profile.gender,
          address: profile.address,
          province: profile.province,
          city: profile.city,
          district: profile.district,
          village: profile.village,
          postalCode: profile.postalCode,
          occupation: profile.occupation,
          employerName: profile.employerName || undefined,
          monthlyIncome: profile.monthlyIncome ? Number(profile.monthlyIncome) : undefined,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || "Gagal menyimpan profil");
      setFeedback({ type: "success", text: "Profil berhasil disimpan." });
      reload();
      await refresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ktpFile && !selfieFile) {
      setFeedback({ type: "error", text: "Pilih foto KTP dan/atau Selfie terlebih dahulu." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      if (ktpFile) fd.append("ktp", ktpFile);
      if (selfieFile) fd.append("selfie", selfieFile);

      const res = await fetch("/api/v1/kyc/upload", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || "Gagal mengunggah KYC");
      setKtpFile(null);
      setSelfieFile(null);
      setFeedback({ type: "success", text: resData.message || "Dokumen KYC berhasil diunggah." });
      reload();
      await refresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Gagal mengunggah KYC" });
    } finally {
      setSaving(false);
    }
  };

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(bankForm),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || "Gagal menambahkan rekening");
      setBankForm({ bankName: "", accountNumber: "", accountName: "" });
      setFeedback({ type: "success", text: "Rekening bank berhasil ditambahkan." });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/emergency-contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(contactForm),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || "Gagal menyimpan kontak darurat");
      setContactForm({ name: "", relationship: "", phone: "" });
      setFeedback({ type: "success", text: "Kontak darurat berhasil ditambahkan." });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "profile", label: "Data Pribadi", icon: UserCircle },
    { id: "kyc", label: "Verifikasi KYC", icon: ShieldCheck },
    { id: "bank", label: "Rekening Bank", icon: Building2 },
    { id: "contact", label: "Kontak Darurat", icon: PhoneCall },
  ];

  return (
    <PageTransition className="space-y-5 max-w-4xl">
      <PageHeader
        title="Profil, KYC & Rekening"
        description="Kelola data identitas legal, dokumen KYC privat, rekening pencairan, dan kontak darurat."
      />

      <FeedbackBanner
        message={feedback?.text ?? null}
        type={feedback?.type ?? "info"}
        onClose={() => setFeedback(null)}
      />

      {/* Animated Pill Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`relative shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors ${
                active
                  ? "text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="profile-tab-bg"
                  transition={SPRING_SMOOTH}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4]"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === "profile" && (
          <motion.form
            key="tab-profile"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: EASE_SMOOTH }}
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Data Pribadi Nasabah</h2>
              <StatusBadge status={profile.isComplete ? "VERIFIED" : "PENDING"} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: "Nama Lengkap *", key: "fullName", required: true },
                { label: "NIK (16 digit) *", key: "nik", required: true, digits: true, max: 16 },
                { label: "Tempat Lahir *", key: "birthPlace", required: true },
                { label: "Pekerjaan *", key: "occupation", required: true },
                { label: "Perusahaan / Instansi", key: "employerName", required: false },
                { label: "Provinsi *", key: "province", required: true },
                { label: "Kota / Kabupaten *", key: "city", required: true },
                { label: "Kecamatan *", key: "district", required: true },
                { label: "Kelurahan / Desa *", key: "village", required: true },
                { label: "Kode Pos *", key: "postalCode", required: true, digits: true, max: 5 },
              ].map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {f.label}
                  </label>
                  <input
                    required={f.required}
                    maxLength={f.max}
                    value={String(profile[f.key as keyof ProfileData] ?? "")}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        [f.key]: f.digits
                          ? e.target.value.replace(/\D/g, "")
                          : e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#075985] focus:outline-none"
                  />
                </div>
              ))}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jenis Kelamin *
                </label>
                <select
                  value={profile.gender}
                  onChange={(e) =>
                    setProfile({ ...profile, gender: e.target.value as ProfileData["gender"] })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="MALE">Laki-laki</option>
                  <option value="FEMALE">Perempuan</option>
                  <option value="OTHER">Lainnya</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal Lahir *
                </label>
                <input
                  required
                  type="date"
                  value={profile.birthDate}
                  onChange={(e) => setProfile({ ...profile, birthDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Penghasilan / Bulan (Rp) *
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  value={profile.monthlyIncome}
                  onChange={(e) => setProfile({ ...profile, monthlyIncome: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alamat Lengkap *
                </label>
                <input
                  required
                  value={profile.address}
                  onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#075985] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0C4A6E] disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Data Pribadi"}
              </motion.button>
            </div>
          </motion.form>
        )}

        {activeTab === "kyc" && (
          <motion.div
            key="tab-kyc"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: EASE_SMOOTH }}
          >
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Verifikasi Identitas (KYC)</h2>
                  <p className="text-xs text-slate-500">
                    File dilindungi enkripsi akses privat dan hash integritas SHA-256.
                  </p>
                </div>
                <StatusBadge
                  status={
                    user?.kycVerified
                      ? "VERIFIED"
                      : user?.kycPending
                        ? "PENDING"
                        : user?.kycRejected
                          ? "REJECTED"
                          : "DRAFT"
                  }
                />
              </div>

              {kycDocs.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {kycDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-800">{doc.type}</p>
                        {doc.rejectionReason && (
                          <p className="text-xs text-red-600 mt-0.5">Alasan: {doc.rejectionReason}</p>
                        )}
                      </div>
                      <StatusBadge status={doc.verificationStatus} />
                    </div>
                  ))}
                </div>
              )}

              {!user?.kycVerified && (
                <form onSubmit={handleUploadKyc} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="rounded-2xl border-2 border-dashed border-slate-300 bg-[#F8FAFC] p-5 text-center cursor-pointer hover:border-[#0EA5A4]">
                    <Upload className="mx-auto h-6 w-6 text-[#075985]" />
                    <p className="mt-2 text-xs font-bold text-slate-700">Foto KTP (Maks 5MB)</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {ktpFile ? ktpFile.name : "Ketuk untuk memilih gambar"}
                    </p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setKtpFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                  <label className="rounded-2xl border-2 border-dashed border-slate-300 bg-[#F8FAFC] p-5 text-center cursor-pointer hover:border-[#0EA5A4]">
                    <Upload className="mx-auto h-6 w-6 text-[#0EA5A4]" />
                    <p className="mt-2 text-xs font-bold text-slate-700">Selfie Memegang KTP</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {selfieFile ? selfieFile.name : "Ketuk untuk memilih gambar"}
                    </p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setSelfieFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                  <div className="sm:col-span-2 flex justify-end">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="submit"
                      disabled={saving || !profile.isComplete}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4" />
                      Unggah Dokumen KYC
                    </motion.button>
                  </div>
                </form>
              )}
            </AnimatedCard>
          </motion.div>
        )}

        {activeTab === "bank" && (
          <motion.div
            key="tab-bank"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: EASE_SMOOTH }}
          >
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Rekening Bank Pencairan</h2>
              <div className="space-y-2.5">
                {bankAccounts.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-sm"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {b.bankName} — {b.accountNumber}
                      </p>
                      <p className="text-xs text-slate-500">a.n. {b.accountName}</p>
                    </div>
                    <StatusBadge status={b.isVerified ? "VERIFIED" : "PENDING"} />
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddBank} className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2 border-t border-slate-100">
                <input
                  required
                  placeholder="Nama Bank (BSI, BCA, BRI)"
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Nomor Rekening"
                  value={bankForm.accountNumber}
                  onChange={(e) =>
                    setBankForm({ ...bankForm, accountNumber: e.target.value.replace(/\D/g, "") })
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Nama Pemilik Rekening"
                  value={bankForm.accountName}
                  onChange={(e) => setBankForm({ ...bankForm, accountName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-[#075985] px-5 py-2 text-sm font-semibold text-white"
                  >
                    Tambah Rekening
                  </button>
                </div>
              </form>
            </AnimatedCard>
          </motion.div>
        )}

        {activeTab === "contact" && (
          <motion.div
            key="tab-contact"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: EASE_SMOOTH }}
          >
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Kontak Darurat</h2>
              <div className="space-y-2.5">
                {contacts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-sm"
                  >
                    <p className="font-bold text-slate-900">
                      {c.name} ({c.relationship})
                    </p>
                    <p className="text-xs text-slate-500">{c.phone}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddContact} className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2 border-t border-slate-100">
                <input
                  required
                  placeholder="Nama Kontak"
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Hubungan (Orang Tua/Pasangan)"
                  value={contactForm.relationship}
                  onChange={(e) => setContactForm({ ...contactForm, relationship: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="No. Telepon (+62...)"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-[#0EA5A4] px-5 py-2 text-sm font-semibold text-white"
                  >
                    Tambah Kontak Darurat
                  </button>
                </div>
              </form>
            </AnimatedCard>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
