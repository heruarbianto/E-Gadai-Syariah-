"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR } from "@/app/lib/format";

interface AppItem {
  id: string;
  applicationNumber: string;
  status: string;
  customer: { email: string; profile?: { fullName: string } | null };
  item: { id: string; itemCode: string; name: string; category: string } | null;
  valuations: Array<{
    id: string;
    status: string;
    marketValue: string;
    collateralValue: string;
    maximumQardh: string;
    approvedQardh: string | null;
    appraiserId: string;
  }>;
}

export default function ValuationPage() {
  const { user, hasAnyRole } = useAuth();
  const canApprove = hasAnyRole(["ADMIN", "SUPER_ADMIN"]);
  const [selectedAppId, setSelectedAppId] = useState("");
  const [form, setForm] = useState({
    marketValue: "",
    collateralValue: "",
    maximumQardh: "",
    valuationNotes: "",
  });
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchApps = useCallback(async () => {
    const res = await fetch("/api/v1/pawn?status=UNDER_REVIEW", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.applications ?? []) as AppItem[];
  }, []);

  const { data, reload } = useAsyncData(fetchApps, []);
  const apps = data ?? [];
  const selectedApp = apps.find((a) => a.id === selectedAppId);

  const handleCreateAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp?.item) return;
    setBusy(true);
    setMsg(null);
    try {
      const createRes = await fetch("/api/v1/valuation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "create",
          applicationId: selectedApp.id,
          itemId: selectedApp.item.id,
          marketValue: Number(form.marketValue),
          collateralValue: Number(form.collateralValue),
          maximumQardh: Number(form.maximumQardh),
          valuationNotes: form.valuationNotes || undefined,
        }),
      });
      const createData = await createRes.json();
      if (!createRes.ok) throw new Error(createData.message || "Gagal membuat penilaian");

      const submitRes = await fetch("/api/v1/valuation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "submit",
          valuationId: createData.valuation.id,
        }),
      });
      const submitData = await submitRes.json();
      if (!submitRes.ok) throw new Error(submitData.message || "Gagal mengirim penilaian");

      setMsg({ type: "success", text: "Taksiran berhasil dikirim untuk persetujuan Admin." });
      setForm({ marketValue: "", collateralValue: "", maximumQardh: "", valuationNotes: "" });
      setSelectedAppId("");
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal memproses taksiran" });
    } finally {
      setBusy(false);
    }
  };

  const handleValuationDecision = async (
    valuationId: string,
    action: "approve" | "reject",
    maximumQardh?: string
  ) => {
    setMsg(null);
    const body: Record<string, unknown> = { action, valuationId };
    if (action === "approve" && maximumQardh) body.approvedQardh = Number(maximumQardh);
    if (action === "reject") {
      const reason = window.prompt("Alasan penolakan taksiran:") ?? "";
      if (!reason.trim()) return;
      body.reason = reason;
    }

    const res = await fetch("/api/v1/valuation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg({ type: "success", text: `Taksiran berhasil di-${action}.` });
      reload();
    } else {
      setMsg({ type: "error", text: d.message || "Gagal memproses keputusan taksiran" });
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Workbench Taksiran Barang (Valuation)"
        description="Penilai menetapkan nilai pasar, nilai jaminan, & maksimum Qardh. Persetujuan taksiran dipisah pada peran Admin (Segregation of Duties)."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnimatedCard hoverLift={false} className="lg:col-span-7 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Antrean UNDER_REVIEW ({apps.length})
          </h2>
          {apps.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Tidak ada pengajuan menunggu taksiran.
            </p>
          ) : (
            <div className="space-y-3">
              {apps.map((app) => {
                const latestVal = app.valuations[0];
                return (
                  <div
                    key={app.id}
                    className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                      selectedAppId === app.id
                        ? "border-[#075985] bg-sky-50/50"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#075985]">
                          {app.applicationNumber}
                        </p>
                        <p className="text-xs text-slate-600">
                          {app.item?.name} ({app.item?.category}) ·{" "}
                          {app.customer.profile?.fullName || app.customer.email}
                        </p>
                      </div>
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => setSelectedAppId(app.id)}
                        className="rounded-xl border border-[#075985] px-3 py-1.5 text-xs font-semibold text-[#075985] hover:bg-[#075985] hover:text-white transition-colors"
                      >
                        Nilai Barang
                      </motion.button>
                    </div>

                    {latestVal && (
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">Hasil Taksiran</span>
                          <StatusBadge status={latestVal.status} />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <p className="text-[10px] text-slate-500">Pasar</p>
                            <p className="font-bold">{formatIDR(latestVal.marketValue)}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500">Jaminan</p>
                            <p className="font-bold">{formatIDR(latestVal.collateralValue)}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500">Maks Qardh</p>
                            <p className="font-bold text-[#075985]">
                              {formatIDR(latestVal.maximumQardh)}
                            </p>
                          </div>
                        </div>
                        {canApprove &&
                          latestVal.status === "SUBMITTED" &&
                          latestVal.appraiserId !== user?.id && (
                            <div className="flex gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleValuationDecision(
                                    latestVal.id,
                                    "approve",
                                    latestVal.maximumQardh
                                  )
                                }
                                className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Setujui Taksiran
                              </button>
                              <button
                                type="button"
                                onClick={() => handleValuationDecision(latestVal.id, "reject")}
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Tolak
                              </button>
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </AnimatedCard>

        <AnimatedCard hoverLift={false} className="lg:col-span-5 p-6 h-fit">
          <form onSubmit={handleCreateAndSubmit} className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Form Input Taksiran</h2>
            {!selectedApp ? (
              <p className="text-sm text-slate-500">
                Pilih pengajuan dari panel kiri untuk mulai menilai barang.
              </p>
            ) : (
              <>
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs">
                  <p className="font-bold text-[#075985]">
                    {selectedApp.applicationNumber} — {selectedApp.item?.name}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Aturan: Maks Qardh &le; Nilai Jaminan &le; Nilai Pasar
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Estimasi Nilai Pasar (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.marketValue}
                    onChange={(e) => setForm({ ...form, marketValue: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nilai Jaminan Internal (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.collateralValue}
                    onChange={(e) => setForm({ ...form, collateralValue: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Batas Maksimum Qardh (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.maximumQardh}
                    onChange={(e) => setForm({ ...form, maximumQardh: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Appraisal
                  </label>
                  <textarea
                    rows={3}
                    value={form.valuationNotes}
                    onChange={(e) => setForm({ ...form, valuationNotes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
                >
                  {busy ? "Menyimpan..." : "Simpan & Kirim Taksiran"}
                </motion.button>
              </>
            )}
          </form>
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}
