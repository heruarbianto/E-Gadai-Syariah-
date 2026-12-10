"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDateTime, generateIdempotencyKey } from "@/app/lib/format";

interface ReadyApp {
  id: string;
  applicationNumber: string;
  status: string;
  qardhAmount: number;
  customer: { name: string; email: string };
  item: { name: string } | null;
}

interface DisbursementRow {
  id: string;
  disbursementNumber: string;
  amount: string;
  method: string;
  status: string;
  paidAt: string | null;
  application: {
    applicationNumber: string;
    customer: { email: string; profile?: { fullName: string } | null };
  };
}

export default function DisbursementPage() {
  const [methodMap, setMethodMap] = useState<Record<string, "CASH" | "BANK_TRANSFER">>({});
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchDisbursements = useCallback(async () => {
    const [appRes, disbRes] = await Promise.all([
      fetch("/api/v1/dashboard/applications?status=AGREEMENT_SIGNED&limit=50", {
        credentials: "include",
      }),
      fetch("/api/v1/disbursement", { credentials: "include" }),
    ]);
    return {
      readyApps: (appRes.ok ? (await appRes.json()).applications ?? [] : []) as ReadyApp[],
      history: (disbRes.ok ? (await disbRes.json()).disbursements ?? [] : []) as DisbursementRow[],
    };
  }, []);

  const { data, reload } = useAsyncData(fetchDisbursements, []);
  const readyApps = data?.readyApps ?? [];
  const history = data?.history ?? [];

  const handleDisburse = async (applicationId: string) => {
    setBusyId(applicationId);
    setMsg(null);
    const method = methodMap[applicationId] ?? "CASH";
    try {
      const res = await fetch("/api/v1/disbursement", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": generateIdempotencyKey(),
        },
        credentials: "include",
        body: JSON.stringify({ action: "disburse", applicationId, method }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal mencairkan dana");

      setMsg({
        type: "success",
        text: `Pencairan ${d.disbursement.disbursementNumber} berhasil! Kas, Jurnal, Settlement & Jatuh Tempo tercatat, status kini ACTIVE.`,
      });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal memproses" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Pencairan Dana (Disbursement & Cash Control)"
        description="Kasir mengeksekusi pencairan Qardh untuk akad bertanda tangan lengkap secara atomik, idempoten, dan tercatat di jurnal."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <AnimatedCard hoverLift={false} className="p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          Siap Dicairkan — AGREEMENT_SIGNED ({readyApps.length})
        </h2>
        {readyApps.length === 0 ? (
          <p className="text-sm text-slate-500">Tidak ada akad menunggu pencairan.</p>
        ) : (
          <div className="space-y-3">
            {readyApps.map((app) => (
              <div
                key={app.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4"
              >
                <div>
                  <p className="font-bold text-sm text-[#075985]">{app.applicationNumber}</p>
                  <p className="text-xs text-slate-600">
                    {app.customer.name} · {app.item?.name ?? "-"}
                  </p>
                  <p className="text-sm font-bold text-slate-900 mt-1">
                    Qardh (Server): {formatIDR(app.qardhAmount)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={methodMap[app.id] ?? "CASH"}
                    onChange={(e) =>
                      setMethodMap((prev) => ({
                        ...prev,
                        [app.id]: e.target.value as "CASH" | "BANK_TRANSFER",
                      }))
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="CASH">Tunai (Kas 111)</option>
                    <option value="BANK_TRANSFER">Transfer Bank (112)</option>
                  </select>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleDisburse(app.id)}
                    className="rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-white hover:bg-green-600 disabled:opacity-50"
                  >
                    {busyId === app.id ? "Memproses..." : "Cairkan & Aktifkan"}
                  </motion.button>
                </div>
              </div>
            ))}
          </div>
        )}
      </AnimatedCard>

      <AnimatedCard hoverLift={false} className="overflow-x-auto">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">Riwayat Pencairan Dana</h2>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Belum ada riwayat pencairan.</div>
        ) : (
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">No. Pencairan</th>
                <th className="px-5 py-3">Pengajuan</th>
                <th className="px-5 py-3">Nasabah</th>
                <th className="px-5 py-3">Nominal</th>
                <th className="px-5 py-3">Metode</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Waktu Cair</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((d) => (
                <tr key={d.id} className="hover:bg-sky-50/40">
                  <td className="px-5 py-3.5 font-semibold text-[#075985]">{d.disbursementNumber}</td>
                  <td className="px-5 py-3.5">{d.application.applicationNumber}</td>
                  <td className="px-5 py-3.5">
                    {d.application.customer.profile?.fullName || d.application.customer.email}
                  </td>
                  <td className="px-5 py-3.5 font-bold">{formatIDR(d.amount)}</td>
                  <td className="px-5 py-3.5 text-xs">{d.method}</td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateTime(d.paidAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AnimatedCard>
    </PageTransition>
  );
}
