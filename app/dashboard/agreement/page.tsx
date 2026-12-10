"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDate } from "@/app/lib/format";
import { FileSignature, Printer } from "lucide-react";

interface AgreementAppRow {
  id: string;
  applicationNumber: string;
  status: string;
  customer: { name: string; email: string };
  item: { name: string } | null;
  qardhAmount: number;
  agreement: {
    id: string;
    agreementNumber: string;
    status: string;
    totalRepaymentAmount: number;
    maturityDate: string;
    signedParties: string[];
  } | null;
}

export default function AgreementsPage() {
  const { isStaff } = useAuth();
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchAgreements = useCallback(async () => {
    const res = await fetch("/api/v1/dashboard/applications?limit=100", {
      credentials: "include",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return ((data.applications ?? []) as AgreementAppRow[]).filter((a) =>
      [
        "ITEM_RECEIVED",
        "AGREEMENT_SIGNED",
        "DISBURSED",
        "ACTIVE",
        "PARTIALLY_PAID",
        "PAID_OFF",
        "COMPLETED",
      ].includes(a.status)
    );
  }, []);

  const { data, reload } = useAsyncData(fetchAgreements, []);
  const apps = data ?? [];

  const handleGenerate = async (applicationId: string) => {
    setBusyId(applicationId);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/agreement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "create", applicationId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal menerbitkan akad");
      setMsg({ type: "success", text: `Akad ${d.agreement.agreementNumber} diterbitkan.` });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal menerbitkan" });
    } finally {
      setBusyId(null);
    }
  };

  const handleSign = async (agreementId: string) => {
    setBusyId(agreementId);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/agreement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "sign", agreementId, signatureType: "ELECTRONIC" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal menandatangani akad");
      setMsg({
        type: "success",
        text: d.fullySigned
          ? "Kedua pihak telah menandatangani! Status kini AGREEMENT_SIGNED."
          : "Tanda tangan berhasil dicatat. Menunggu pihak lainnya.",
      });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal menandatangani" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Akad Qardh wal Rahn & Tanda Tangan"
        description="Penerbitan dokumen akad dari template versi aktif, tanda tangan elektronik dua pihak, dan cetak resmi."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <AnimatedCard hoverLift={false} className="overflow-x-auto">
        {apps.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada transaksi pada tahap akad.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pengajuan / Akad</th>
                <th className="px-5 py-3">Nasabah &amp; Barang</th>
                <th className="px-5 py-3">Total Kewajiban</th>
                <th className="px-5 py-3">Jatuh Tempo</th>
                <th className="px-5 py-3">Tanda Tangan</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {apps.map((app) => {
                const partyNeeded = isStaff ? "COMPANY" : "CUSTOMER";
                const canSign =
                  app.agreement &&
                  (app.agreement.status === "GENERATED" || app.agreement.status === "PRINTED") &&
                  !app.agreement.signedParties.includes(partyNeeded);

                return (
                  <tr key={app.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#075985]">{app.applicationNumber}</p>
                      {app.agreement && (
                        <p className="text-xs text-slate-500">{app.agreement.agreementNumber}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{app.customer.name}</p>
                      <p className="text-xs text-slate-500">{app.item?.name ?? "-"}</p>
                    </td>
                    <td className="px-5 py-3.5 font-semibold">
                      {app.agreement
                        ? formatIDR(app.agreement.totalRepaymentAmount)
                        : formatIDR(app.qardhAmount)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {app.agreement ? formatDate(app.agreement.maturityDate) : "-"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {app.agreement?.signedParties.join(", ") || "Belum ada"}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={app.agreement?.status ?? app.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                      {!app.agreement && isStaff && app.status === "ITEM_RECEIVED" && (
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => handleGenerate(app.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#075985] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <FileSignature className="h-3.5 w-3.5" />
                          Terbitkan Akad
                        </motion.button>
                      )}
                      {canSign && app.agreement && (
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          disabled={busyId === app.agreement.id}
                          onClick={() => handleSign(app.agreement!.id)}
                          className="rounded-xl bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          TTD ({partyNeeded})
                        </motion.button>
                      )}
                      {app.agreement && (
                        <Link
                          href={`/agreement/${app.agreement.id}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Cetak
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </AnimatedCard>
    </PageTransition>
  );
}
