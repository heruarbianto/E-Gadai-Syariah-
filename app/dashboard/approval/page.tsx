"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR } from "@/app/lib/format";

interface ApprovalApp {
  id: string;
  applicationNumber: string;
  status: string;
  requestedDurationDays: number;
  customer: { email: string; profile?: { fullName: string } | null };
  item: { name: string; category: string } | null;
}

interface FeePreview {
  applicationId: string;
  durationDays: number;
  maximumQardh: string;
  suggestedQardh: string;
  ujrahAmount: string;
  administrativeFee: string;
  totalRepaymentAmount: string;
  ujrahRuleName: string;
  adminRuleName: string;
}

export default function ApprovalPage() {
  const [selectedId, setSelectedId] = useState("");
  const [preview, setPreview] = useState<FeePreview | null>(null);
  const [approvedQardh, setApprovedQardh] = useState("");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchApps = useCallback(async () => {
    const res = await fetch("/api/v1/pawn?status=UNDER_REVIEW", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.applications ?? []) as ApprovalApp[];
  }, []);

  const { data, reload } = useAsyncData(fetchApps, []);
  const apps = data ?? [];

  const handleSelect = async (appId: string) => {
    setSelectedId(appId);
    setPreview(null);
    setMsg(null);
    const res = await fetch(`/api/v1/approval?applicationId=${appId}`, { credentials: "include" });
    const d = await res.json();
    if (res.ok && d.preview) {
      setPreview(d.preview);
      setApprovedQardh(String(Number(d.preview.suggestedQardh)));
    } else {
      setMsg({ type: "error", text: d.message || "Belum ada taksiran berstatus APPROVED." });
    }
  };

  const handleDecision = async (action: "approve" | "reject" | "revision") => {
    if (!selectedId) return;
    setBusy(true);
    setMsg(null);
    try {
      const payload: Record<string, unknown> = { action, applicationId: selectedId };
      if (action === "approve") {
        payload.approvedQardh = Number(approvedQardh);
        payload.notes = notes || undefined;
      } else if (action === "reject") {
        const reason = notes.trim() || window.prompt("Alasan penolakan:") || "";
        if (!reason.trim()) return;
        payload.rejectionReason = reason;
      } else {
        const revNotes = notes.trim() || window.prompt("Catatan revisi:") || "";
        if (!revNotes.trim()) return;
        payload.notes = revNotes;
      }

      const res = await fetch("/api/v1/approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal memproses keputusan");

      setMsg({
        type: "success",
        text:
          action === "approve"
            ? "Pengajuan DISETUJUI! FeeSnapshot dibekukan & batas antar barang 3 hari aktif."
            : `Keputusan ${action} berhasil dicatat.`,
      });
      setSelectedId("");
      setPreview(null);
      setNotes("");
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal memproses" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Konsol Persetujuan & Fee Snapshot"
        description="Tarif Ujrah & Administrasi dihitung otomatis oleh server dari FeeRule aktif dan dibekukan permanen untuk akad."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnimatedCard hoverLift={false} className="lg:col-span-7 p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">Antrean Keputusan ({apps.length})</h2>
          {apps.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Tidak ada pengajuan menunggu persetujuan.
            </p>
          ) : (
            apps.map((app) => (
              <div
                key={app.id}
                className={`flex items-center justify-between rounded-xl border p-4 transition-colors ${
                  selectedId === app.id ? "border-[#075985] bg-sky-50/50" : "border-slate-200"
                }`}
              >
                <div>
                  <p className="font-bold text-sm text-[#075985]">{app.applicationNumber}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {app.item?.name} · {app.requestedDurationDays} hari ·{" "}
                    {app.customer.profile?.fullName || app.customer.email}
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => handleSelect(app.id)}
                  className="rounded-xl bg-[#075985] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0C4A6E]"
                >
                  Tinjau &amp; Putuskan
                </motion.button>
              </div>
            ))
          )}
        </AnimatedCard>

        <AnimatedCard hoverLift={false} className="lg:col-span-5 p-6 space-y-4 h-fit">
          <h2 className="text-base font-bold text-slate-900">Keputusan Admin Cabang</h2>
          {!selectedId ? (
            <p className="text-sm text-slate-500">
              Pilih pengajuan di sebelah kiri untuk memuat kalkulasi FeeRule dari server.
            </p>
          ) : (
            <>
              {preview && (
                <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/80 to-sky-50/60 p-4 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Maksimum Qardh (Valuation)</span>
                    <strong className="text-slate-900">{formatIDR(preview.maximumQardh)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{preview.ujrahRuleName}</span>
                    <strong className="text-slate-900">{formatIDR(preview.ujrahAmount)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{preview.adminRuleName}</span>
                    <strong className="text-slate-900">{formatIDR(preview.administrativeFee)}</strong>
                  </div>
                  <div className="flex justify-between border-t border-teal-200 pt-2 text-sm">
                    <span className="font-bold text-[#075985]">Total Kewajiban (Server)</span>
                    <strong className="text-[#075985]">
                      {formatIDR(preview.totalRepaymentAmount)}
                    </strong>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nominal Qardh Disetujui (Rp)
                </label>
                <input
                  type="number"
                  min={1}
                  value={approvedQardh}
                  onChange={(e) => setApprovedQardh(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan / Alasan Keputusan
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={busy || !preview}
                  onClick={() => handleDecision("approve")}
                  className="flex-1 rounded-xl bg-[#22C55E] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-green-600 disabled:opacity-50"
                >
                  Setujui (+Deadline 3 Hari)
                </motion.button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision("revision")}
                  className="rounded-xl bg-[#F59E0B] px-4 py-2.5 text-xs sm:text-sm font-bold text-white"
                >
                  Revisi
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision("reject")}
                  className="rounded-xl bg-red-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white"
                >
                  Tolak
                </button>
              </div>
            </>
          )}
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}
