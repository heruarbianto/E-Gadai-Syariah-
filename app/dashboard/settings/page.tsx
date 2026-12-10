"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard } from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR } from "@/app/lib/format";

interface FeeRuleRow {
  id: string;
  name: string;
  type: string;
  calculationType: string;
  itemCategory: string | null;
  fixedAmount: string | null;
  amountPerDay: string | null;
  amountPerPeriod: string | null;
  isActive: boolean;
}

export default function SettingsAndFeeRulesPage() {
  const [schedulerResult, setSchedulerResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchRules = useCallback(async () => {
    const res = await fetch("/api/v1/fee-rules", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.feeRules ?? []) as FeeRuleRow[];
  }, []);

  const { data, reload } = useAsyncData(fetchRules, []);
  const rules = data ?? [];

  const toggleRule = async (id: string, isActive: boolean) => {
    await fetch("/api/v1/fee-rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id, isActive: !isActive }),
    });
    reload();
  };

  const runSchedulers = async () => {
    setBusy(true);
    setSchedulerResult(null);
    try {
      const res = await fetch("/api/v1/cron/schedulers?job=all", {
        method: "POST",
        credentials: "include",
      });
      const d = await res.json();
      setSchedulerResult(JSON.stringify(d.result ?? d, null, 2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Tarif Ujrah/Admin & Penjadwal Sistem"
        description="Perubahan tarif hanya berlaku untuk transaksi baru; akad lama selalu terkunci pada FeeSnapshot."
      />

      <AnimatedCard hoverLift={false} className="overflow-x-auto">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">Aturan Tarif Aktif (FeeRule)</h2>
        </div>
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">Nama Tarif</th>
              <th className="px-5 py-3">Tipe</th>
              <th className="px-5 py-3">Perhitungan</th>
              <th className="px-5 py-3">Kategori</th>
              <th className="px-5 py-3">Nominal</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rules.map((r) => (
              <tr key={r.id} className="hover:bg-sky-50/30">
                <td className="px-5 py-3.5 font-semibold text-slate-900">{r.name}</td>
                <td className="px-5 py-3.5 text-xs">{r.type}</td>
                <td className="px-5 py-3.5 text-xs">{r.calculationType}</td>
                <td className="px-5 py-3.5 text-xs">{r.itemCategory ?? "SEMUA"}</td>
                <td className="px-5 py-3.5 font-bold text-[#075985]">
                  {r.amountPerDay
                    ? `${formatIDR(r.amountPerDay)} / hari`
                    : r.fixedAmount
                      ? formatIDR(r.fixedAmount)
                      : r.amountPerPeriod
                        ? `${formatIDR(r.amountPerPeriod)} / periode`
                        : "-"}
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={r.isActive ? "ACTIVE" : "CANCELLED"} />
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleRule(r.id, r.isActive)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {r.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AnimatedCard>

      <AnimatedCard hoverLift={false} className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Scheduler &amp; Background Jobs (Point 70)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              delivery-deadline-checker · maturity-reminder · default-checker · auction-scheduler ·
              notification-dispatcher · reconciliation-job
            </p>
          </div>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            disabled={busy}
            onClick={runSchedulers}
            className="rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-4 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-50"
          >
            {busy ? "Menjalankan..." : "Jalankan Semua Scheduler"}
          </motion.button>
        </div>

        {schedulerResult && (
          <pre className="rounded-2xl bg-slate-900 text-emerald-300 p-4 text-xs overflow-x-auto">
            {schedulerResult}
          </pre>
        )}
      </AnimatedCard>
    </PageTransition>
  );
}
