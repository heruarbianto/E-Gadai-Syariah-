"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR } from "@/app/lib/format";

interface SettlementApp {
  id: string;
  applicationNumber: string;
  status: string;
  customer: { name: string; email: string };
  item: { name: string; storageLocation: string | null } | null;
  settlement: { totalDue: number; totalPaid: number; remainingAmount: number } | null;
}

export default function SettlementAndReleasePage() {
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchSettlements = useCallback(async () => {
    const [pRes, dRes] = await Promise.all([
      fetch("/api/v1/dashboard/applications?status=PAID_OFF&limit=50", { credentials: "include" }),
      fetch("/api/v1/dashboard/applications?status=DEFAULTED&limit=50", { credentials: "include" }),
    ]);
    return {
      paidOffApps: (pRes.ok ? (await pRes.json()).applications ?? [] : []) as SettlementApp[],
      defaultedApps: (dRes.ok ? (await dRes.json()).applications ?? [] : []) as SettlementApp[],
    };
  }, []);

  const { data, reload } = useAsyncData(fetchSettlements, []);
  const paidOffApps = data?.paidOffApps ?? [];
  const defaultedApps = data?.defaultedApps ?? [];

  const handleRelease = async (applicationId: string) => {
    setBusyId(applicationId);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "release",
          applicationId,
          condition: "GOOD",
          description: "Inspeksi keluar sesuai kondisi penerimaan",
          customerConfirmed: true,
          notes: "Barang diserahkan kembali kepada nasabah setelah pelunasan penuh",
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal melepas barang");
      setMsg({
        type: "success",
        text: "Inspeksi keluar & Pelepasan Barang berhasil! Status gudang RELEASED dan transaksi COMPLETED.",
      });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal melepas barang" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDefaultSettlement = async (applicationId: string) => {
    setBusyId(applicationId);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "default-settlement",
          applicationId,
          notes: "Memasuki tahap penyelesaian wanprestasi sebelum lelang syariah",
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal memproses wanprestasi");
      setMsg({
        type: "success",
        text: "Transaksi dipindahkan ke status SETTLEMENT dan siap didaftarkan ke Lelang Syariah.",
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
        title="Pelunasan, Inspeksi Keluar & Pelepasan Barang"
        description="Pelepasan jaminan lunas (PAID_OFF → COMPLETED) serta penanganan transaksi wanprestasi (DEFAULTED → SETTLEMENT)."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnimatedCard hoverLift={false} className="p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Barang Lunas Siap Dikembalikan ({paidOffApps.length})
          </h2>
          {paidOffApps.length === 0 ? (
            <p className="text-sm text-slate-500">Tidak ada barang lunas menunggu pengembalian.</p>
          ) : (
            paidOffApps.map((app) => (
              <div
                key={app.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm text-[#075985]">{app.applicationNumber}</p>
                    <StatusBadge status={app.status} />
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {app.customer.name} · {app.item?.name} (Rak: {app.item?.storageLocation ?? "-"})
                  </p>
                  <p className="text-xs text-emerald-700 font-bold mt-0.5">
                    Terbayar: {formatIDR(app.settlement?.totalPaid ?? 0)}
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  disabled={busyId === app.id}
                  onClick={() => handleRelease(app.id)}
                  className="rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-white hover:bg-green-600 disabled:opacity-50"
                >
                  {busyId === app.id ? "Memproses..." : "Inspeksi & Lepas Barang"}
                </motion.button>
              </div>
            ))
          )}
        </AnimatedCard>

        <AnimatedCard hoverLift={false} className="p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Transaksi Wanprestasi — DEFAULTED ({defaultedApps.length})
          </h2>
          {defaultedApps.length === 0 ? (
            <p className="text-sm text-slate-500">Tidak ada transaksi berstatus DEFAULTED.</p>
          ) : (
            defaultedApps.map((app) => (
              <div
                key={app.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/40 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm text-red-800">{app.applicationNumber}</p>
                    <StatusBadge status={app.status} />
                  </div>
                  <p className="text-xs text-slate-700 mt-0.5">
                    {app.customer.name} · {app.item?.name} · Sisa:{" "}
                    <strong>{formatIDR(app.settlement?.remainingAmount ?? 0)}</strong>
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  disabled={busyId === app.id}
                  onClick={() => handleDefaultSettlement(app.id)}
                  className="rounded-xl bg-[#F59E0B] px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                >
                  Masuk Tahap Settlement
                </motion.button>
              </div>
            ))
          )}
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}
