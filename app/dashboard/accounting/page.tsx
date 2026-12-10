"use client";

import React, { useCallback } from "react";
import { PageHeader, StatCard, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  StaggerContainer,
  StaggerItem,
} from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR } from "@/app/lib/format";

interface OverviewData {
  trialBalance: {
    totalDebit: string;
    totalCredit: string;
    isBalanced: boolean;
    accounts: Array<{
      accountId: string;
      code: string;
      name: string;
      debit: string;
      credit: string;
      netBalance: string;
    }>;
  } | null;
  reconciliation: {
    summary: {
      totalDisbursed: string;
      totalPayments: string;
      totalCashIn: string;
      totalCashOut: string;
      netCashFlow: string;
      journalBalanced: boolean;
      discrepancyCount: number;
    };
    discrepancies: Array<{ type: string; entityId: string; detail: string }>;
  };
}

export default function AccountingPage() {
  const fetchOverview = useCallback(async () => {
    const res = await fetch("/api/v1/accounting?type=overview", { credentials: "include" });
    if (!res.ok) return null;
    return (await res.json()) as OverviewData;
  }, []);

  const { data, loading } = useAsyncData(fetchOverview, []);

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Akuntansi Double-Entry & Rekonsiliasi Kas"
        description="Neraca saldo (Trial Balance) dan rekonsiliasi otomatis antara Kas, Pencairan, Pembayaran, dan Jurnal."
      />

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white border border-slate-200" />
      ) : !data ? (
        <AnimatedCard hoverLift={false} className="p-8 text-sm text-slate-500">
          Data akuntansi tidak tersedia.
        </AnimatedCard>
      ) : (
        <>
          <StaggerContainer className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StaggerItem>
              <StatCard
                label="Total Pencairan"
                value={formatIDR(data.reconciliation.summary.totalDisbursed)}
                accent="primary"
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="Total Penerimaan Bayar"
                value={formatIDR(data.reconciliation.summary.totalPayments)}
                accent="teal"
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="Arus Kas Bersih"
                value={formatIDR(data.reconciliation.summary.netCashFlow)}
                sublabel={`Kas Masuk: ${formatIDR(data.reconciliation.summary.totalCashIn)}`}
                accent="amber"
              />
            </StaggerItem>
            <StaggerItem>
              <StatCard
                label="Status Rekonsiliasi"
                value={
                  data.reconciliation.summary.discrepancyCount === 0 &&
                  data.reconciliation.summary.journalBalanced
                    ? "SEIMBANG"
                    : `${data.reconciliation.summary.discrepancyCount} SELISIH`
                }
                accent={
                  data.reconciliation.summary.discrepancyCount === 0 ? "green" : "red"
                }
              />
            </StaggerItem>
          </StaggerContainer>

          {data.trialBalance && (
            <AnimatedCard hoverLift={false} className="overflow-x-auto">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  Neraca Saldo (Trial Balance)
                </h2>
                <StatusBadge status={data.trialBalance.isBalanced ? "VERIFIED" : "REJECTED"} />
              </div>
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Kode COA</th>
                    <th className="px-5 py-3">Nama Akun</th>
                    <th className="px-5 py-3 text-right">Debit</th>
                    <th className="px-5 py-3 text-right">Credit</th>
                    <th className="px-5 py-3 text-right">Saldo Bersih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.trialBalance.accounts.map((row) => (
                    <tr key={row.accountId} className="hover:bg-sky-50/30">
                      <td className="px-5 py-2.5 font-mono text-xs font-bold text-[#075985]">
                        {row.code}
                      </td>
                      <td className="px-5 py-2.5">{row.name}</td>
                      <td className="px-5 py-2.5 text-right">{formatIDR(row.debit)}</td>
                      <td className="px-5 py-2.5 text-right">{formatIDR(row.credit)}</td>
                      <td className="px-5 py-2.5 text-right font-semibold">
                        {formatIDR(row.netBalance)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#F8FAFC] font-bold">
                    <td colSpan={2} className="px-5 py-3.5">
                      TOTAL NERACA SALDO
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {formatIDR(data.trialBalance.totalDebit)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {formatIDR(data.trialBalance.totalCredit)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[#075985]">
                      {data.trialBalance.isBalanced ? "BALANCED" : "UNBALANCED"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </AnimatedCard>
          )}
        </>
      )}
    </PageTransition>
  );
}
