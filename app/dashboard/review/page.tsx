"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  FeedbackBanner,
  SPRING_SMOOTH,
} from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatDate } from "@/app/lib/format";
import { CheckCircle2, XCircle, ClipboardCheck, ShieldCheck } from "lucide-react";

interface ReviewApp {
  id: string;
  applicationNumber: string;
  status: string;
  requestedDurationDays: number;
  createdAt: string;
  customer: { name: string; email: string };
  item: { name: string; category: string } | null;
}

interface KycUserRow {
  id: string;
  email: string;
  phone: string;
  status: string;
  profile: { fullName: string; nik: string | null } | null;
  identityDocuments: Array<{
    id: string;
    type: string;
    verificationStatus: string;
    downloadUrl: string;
  }>;
}

export default function ReviewAndKycPage() {
  const { hasAnyRole } = useAuth();
  const canVerifyKyc = hasAnyRole(["ADMIN", "SUPER_ADMIN"]);
  const [tab, setTab] = useState<"applications" | "kyc">("applications");
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchQueues = useCallback(async () => {
    const appRes = await fetch("/api/v1/dashboard/applications?status=SUBMITTED&limit=50", {
      credentials: "include",
    });
    const apps = appRes.ok ? ((await appRes.json()).applications ?? []) : [];

    let kycUsers: KycUserRow[] = [];
    if (canVerifyKyc) {
      const kycRes = await fetch("/api/v1/admin/kyc?status=PENDING&limit=50", {
        credentials: "include",
      });
      if (kycRes.ok) kycUsers = (await kycRes.json()).data ?? [];
    }

    return { apps: apps as ReviewApp[], kycUsers };
  }, [canVerifyKyc]);

  const { data, loading, reload } = useAsyncData(fetchQueues, [canVerifyKyc]);
  const apps = data?.apps ?? [];
  const kycUsers = data?.kycUsers ?? [];

  const handleStartReview = async (applicationId: string) => {
    setMsg(null);
    const res = await fetch(`/api/v1/pawn/${applicationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        action: "startReview",
        notes: "Diambil oleh petugas untuk proses taksiran",
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg({ type: "success", text: "Pengajuan berhasil dipindahkan ke status UNDER_REVIEW." });
      reload();
    } else {
      setMsg({ type: "error", text: d.message || "Gagal memulai review" });
    }
  };

  const handleKycDecision = async (userId: string, action: "VERIFY" | "REJECT") => {
    setMsg(null);
    let rejectionReason: string | undefined;
    if (action === "REJECT") {
      rejectionReason = window.prompt("Masukkan alasan penolakan KYC:") ?? "";
      if (!rejectionReason.trim()) return;
    }

    const res = await fetch("/api/v1/admin/kyc", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId, action, rejectionReason }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg({ type: "success", text: d.message || "Keputusan KYC tersimpan." });
      reload();
    } else {
      setMsg({ type: "error", text: d.message || "Gagal memproses verifikasi KYC" });
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Konsol Review Pengajuan & Verifikasi KYC"
        description="Antrean desktop untuk meninjau pengajuan masuk (SUBMITTED → UNDER_REVIEW) dan verifikasi identitas KYC nasabah."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setTab("applications")}
          className={`relative inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold ${
            tab === "applications" ? "text-white" : "text-slate-600"
          }`}
        >
          {tab === "applications" && (
            <motion.span
              layoutId="review-tab"
              transition={SPRING_SMOOTH}
              className="absolute inset-0 rounded-xl bg-[#075985]"
            />
          )}
          <ClipboardCheck className="relative z-10 h-4 w-4" />
          <span className="relative z-10">Pengajuan Masuk ({apps.length})</span>
        </button>

        {canVerifyKyc && (
          <button
            type="button"
            onClick={() => setTab("kyc")}
            className={`relative inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold ${
              tab === "kyc" ? "text-white" : "text-slate-600"
            }`}
          >
            {tab === "kyc" && (
              <motion.span
                layoutId="review-tab"
                transition={SPRING_SMOOTH}
                className="absolute inset-0 rounded-xl bg-[#0EA5A4]"
              />
            )}
            <ShieldCheck className="relative z-10 h-4 w-4" />
            <span className="relative z-10">Antrean KYC ({kycUsers.length})</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white border border-slate-200" />
      ) : tab === "applications" ? (
        <AnimatedCard hoverLift={false} className="overflow-x-auto">
          {apps.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tidak ada pengajuan baru berstatus SUBMITTED.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">No. Pengajuan</th>
                  <th className="px-5 py-3">Nasabah</th>
                  <th className="px-5 py-3">Barang Jaminan</th>
                  <th className="px-5 py-3">Tenor</th>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {apps.map((app) => (
                  <tr key={app.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3.5 font-semibold text-[#075985]">
                      <Link href={`/dashboard/applications/${app.id}`} className="hover:underline">
                        {app.applicationNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 font-medium">{app.customer.name}</td>
                    <td className="px-5 py-3.5">
                      {app.item?.name ?? "-"} ({app.item?.category ?? "-"})
                    </td>
                    <td className="px-5 py-3.5">{app.requestedDurationDays} hari</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDate(app.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => handleStartReview(app.id)}
                        className="rounded-xl bg-[#075985] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0C4A6E]"
                      >
                        Mulai Review
                      </motion.button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AnimatedCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {kycUsers.length === 0 ? (
            <AnimatedCard hoverLift={false} className="lg:col-span-2 p-10 text-center text-sm text-slate-500">
              Tidak ada antrean KYC yang menunggu verifikasi.
            </AnimatedCard>
          ) : (
            kycUsers.map((u) => (
              <AnimatedCard key={u.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">{u.profile?.fullName || u.email}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {u.email} · {u.phone} · NIK: {u.profile?.nik || "-"}
                    </p>
                  </div>
                  <StatusBadge status={u.status} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {u.identityDocuments.map((doc) => (
                    <a
                      key={doc.id}
                      href={doc.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-center hover:border-[#0EA5A4] transition-colors"
                    >
                      <p className="text-xs font-bold text-[#075985]">{doc.type}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Klik untuk periksa dokumen</p>
                    </a>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => handleKycDecision(u.id, "VERIFY")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#22C55E] py-2 text-xs font-bold text-white hover:bg-green-600"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Setujui &amp; Aktifkan
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => handleKycDecision(u.id, "REJECT")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <XCircle className="h-4 w-4" />
                    Tolak
                  </motion.button>
                </div>
              </AnimatedCard>
            ))
          )}
        </div>
      )}
    </PageTransition>
  );
}
