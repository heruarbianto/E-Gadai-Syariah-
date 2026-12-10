"use client";

import React, { useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  FileText,
  Wallet,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  CreditCard,
  FileSignature,
  Gavel,
  ClipboardCheck,
  Scale,
  Package,
  BookOpen,
} from "lucide-react";
import { useAuth } from "@/app/lib/auth-context";
import { PageHeader, StatCard, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  StaggerContainer,
  StaggerItem,
  AnimatedCard,
  AnimatedProgressBar,
  EASE_SMOOTH,
} from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDate } from "@/app/lib/format";

interface DashboardStats {
  totalApplications: number;
  activeLoans: number;
  pendingReview: number;
  waitingDelivery: number;
  paidOff: number;
  defaulted: number;
  totalDisbursed: number;
  totalOutstanding: number;
  pendingPayments: number;
  pendingKyc: number;
}

interface AppRow {
  id: string;
  applicationNumber: string;
  status: string;
  requestedDurationDays: number;
  qardhAmount: number;
  createdAt: string;
  customer: { name: string; email: string };
  item: { name: string; category: string } | null;
  settlement: { totalDue: number; totalPaid: number; remainingAmount: number } | null;
}

export default function DashboardHomePage() {
  const { user, isStaff } = useAuth();

  const fetchOverview = useCallback(async () => {
    const [statsRes, appsRes] = await Promise.all([
      fetch("/api/v1/dashboard/stats", { credentials: "include" }),
      fetch("/api/v1/dashboard/applications?limit=8", { credentials: "include" }),
    ]);
    const statsJson = statsRes.ok ? await statsRes.json() : { stats: null };
    const appsJson = appsRes.ok ? await appsRes.json() : { applications: [] };
    return {
      stats: statsJson.stats as DashboardStats | null,
      apps: (appsJson.applications ?? []) as AppRow[],
    };
  }, []);

  const { data, loading } = useAsyncData(fetchOverview, []);
  const stats = data?.stats ?? null;
  const apps = data?.apps ?? [];

  const needsOnboarding =
    !isStaff &&
    user &&
    (!user.profileComplete || !user.kycVerified || user.status !== "ACTIVE");

  const onboardingStep = !user?.profileComplete ? 1 : user?.kycPending ? 3 : !user?.kycVerified ? 2 : 3;

  return (
    <PageTransition className="space-y-6">
      {/* CUSTOMER MOBILE-FIRST HERO WALLET CARD */}
      {!isStaff ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_SMOOTH }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#075985] via-[#0B668E] to-[#0EA5A4] p-5 sm:p-7 text-white shadow-[0_20px_45px_-18px_rgba(7,89,133,0.55)]"
        >
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-[#22C55E]/20 blur-2xl" />

          <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-sky-100">
                Assalamu&apos;alaikum, {user?.name || "Nasabah"}
              </p>
              <p className="mt-2 text-[11px] uppercase tracking-wider text-teal-100/90 font-semibold">
                Total Sisa Kewajiban Qardh &amp; Ujrah
              </p>
              <p className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight">
                {loading ? "..." : formatIDR(stats?.totalOutstanding ?? 0)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-sky-100">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 backdrop-blur-xs">
                  <Wallet className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Dicairkan: <strong>{formatIDR(stats?.totalDisbursed ?? 0)}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 backdrop-blur-xs">
                  <Clock className="h-3.5 w-3.5 text-[#22C55E]" />
                  Aktif: <strong>{stats?.activeLoans ?? 0} transaksi</strong>
                </span>
              </div>
            </div>

            {user?.status === "ACTIVE" && (
              <motion.div whileTap={{ scale: 0.96 }}>
                <Link
                  href="/dashboard/applications/new"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-[#075985] shadow-md hover:bg-sky-50 transition-colors"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                  Ajukan Gadai Baru
                </Link>
              </motion.div>
            )}
          </div>

          {/* Mobile-First Quick Action Grid */}
          <div className="relative z-10 mt-6 grid grid-cols-4 gap-2 sm:gap-3 pt-4 border-t border-white/15">
            {[
              { label: "Ajukan", href: user?.status === "ACTIVE" ? "/dashboard/applications/new" : "/dashboard/profile", icon: Plus },
              { label: "Bayar", href: "/dashboard/payments", icon: CreditCard },
              { label: "Akad", href: "/dashboard/agreement", icon: FileSignature },
              { label: "Lelang", href: "/dashboard/auction", icon: Gavel },
            ].map((q) => {
              const Icon = q.icon;
              return (
                <motion.div key={q.label} whileTap={{ scale: 0.94 }}>
                  <Link
                    href={q.href}
                    className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/10 hover:bg-white/20 py-3 px-2 text-center transition-colors backdrop-blur-xs"
                  >
                    <Icon className="h-5 w-5 text-white" />
                    <span className="text-[11px] font-semibold text-white">
                      {q.label}
                    </span>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </motion.section>
      ) : (
        <PageHeader
          title={`Dashboard Operasional — ${user?.name || "Petugas"}`}
          description={`Konsol cabang (${user?.primaryRole}) dengan kontrol penuh atas state machine gadai, kas, lelang, dan akuntansi.`}
        />
      )}

      {/* CUSTOMER ONBOARDING STEPPER */}
      {needsOnboarding && (
        <AnimatedCard hoverLift={false} className="border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/50 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <UserCheck className="h-5 w-5 text-[#F59E0B]" />
                Aktivasi Akun ({onboardingStep}/3 Tahap)
              </div>
              <AnimatedProgressBar
                percent={(onboardingStep / 3) * 100}
                colorClass="bg-gradient-to-r from-[#F59E0B] to-[#22C55E]"
                heightClass="h-2"
              />
              <p className="text-xs sm:text-sm text-amber-800">
                {!user.profileComplete
                  ? "Tahap 1: Lengkapi profil pribadi Anda sesuai KTP."
                  : user.kycPending
                    ? "Tahap 3: Dokumen KYC sedang diverifikasi oleh admin cabang."
                    : "Tahap 2: Unggah foto KTP dan Selfie memegang KTP untuk aktivasi."}
              </p>
            </div>
            <Link
              href="/dashboard/profile"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#075985] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#0C4A6E] shadow-xs"
            >
              Lanjutkan Aktivasi
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </AnimatedCard>
      )}

      {/* KPI STAT CARDS */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : (
        <StaggerContainer className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StaggerItem>
            <StatCard
              label="Total Pengajuan"
              value={stats?.totalApplications ?? 0}
              sublabel={`${stats?.pendingReview ?? 0} menunggu review`}
              accent="primary"
              icon={<FileText className="h-5 w-5" />}
            />
          </StaggerItem>
          <StaggerItem>
            <StatCard
              label="Pinjaman Aktif"
              value={stats?.activeLoans ?? 0}
              sublabel={`${stats?.waitingDelivery ?? 0} tunggu antar barang`}
              accent="teal"
              icon={<Clock className="h-5 w-5" />}
            />
          </StaggerItem>
          <StaggerItem>
            <StatCard
              label="Sisa Kewajiban"
              value={formatIDR(stats?.totalOutstanding ?? 0)}
              sublabel={`Cair: ${formatIDR(stats?.totalDisbursed ?? 0)}`}
              accent="amber"
              icon={<Wallet className="h-5 w-5" />}
            />
          </StaggerItem>
          <StaggerItem>
            <StatCard
              label={isStaff ? "Antrean Verifikasi" : "Transaksi Lunas"}
              value={
                isStaff
                  ? (stats?.pendingPayments ?? 0) + (stats?.pendingKyc ?? 0)
                  : stats?.paidOff ?? 0
              }
              sublabel={
                isStaff
                  ? `${stats?.pendingKyc ?? 0} KYC · ${stats?.pendingPayments ?? 0} bayar`
                  : `${stats?.defaulted ?? 0} wanprestasi`
              }
              accent={stats?.defaulted ? "red" : "green"}
              icon={
                stats?.defaulted ? (
                  <AlertTriangle className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )
              }
            />
          </StaggerItem>
        </StaggerContainer>
      )}

      {/* DESKTOP-FIRST STAFF QUICK WORKBENCH BAR */}
      {isStaff && (
        <StaggerContainer className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "Review & KYC", href: "/dashboard/review", icon: ClipboardCheck, count: (stats?.pendingReview ?? 0) + (stats?.pendingKyc ?? 0) },
            { label: "Taksiran", href: "/dashboard/valuation", icon: Scale },
            { label: "Persetujuan", href: "/dashboard/approval", icon: CheckCircle2 },
            { label: "Gudang", href: "/dashboard/handover", icon: Package, count: stats?.waitingDelivery },
            { label: "Pencairan", href: "/dashboard/disbursement", icon: Wallet },
            { label: "Akuntansi", href: "/dashboard/accounting", icon: BookOpen },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <StaggerItem key={tile.href}>
                <Link
                  href={tile.href}
                  className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 hover:border-[#0EA5A4] hover:shadow-md transition-all"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="rounded-xl bg-sky-50 p-2 text-[#075985] group-hover:bg-[#075985] group-hover:text-white transition-colors">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {tile.label}
                    </span>
                  </div>
                  {typeof tile.count === "number" && tile.count > 0 && (
                    <span className="rounded-full bg-[#F59E0B]/20 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {tile.count}
                    </span>
                  )}
                </Link>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      )}

      {/* RECENT APPLICATIONS — Mobile Cards (< md) + Desktop Table (md+) */}
      <AnimatedCard hoverLift={false} className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Transaksi Gadai Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Pembaruan real-time dari state machine transaksi
            </p>
          </div>
          <Link
            href="/dashboard/applications"
            className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#075985] hover:bg-sky-100 transition-colors"
          >
            Lihat Semua
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {apps.length === 0 ? (
          <div className="p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum ada transaksi gadai
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Pengajuan gadai syariah akan tampil di sini segera setelah dibuat.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile-First Card Stack */}
            <div className="divide-y divide-slate-100 md:hidden">
              {apps.map((app) => {
                const paidPct =
                  app.settlement && app.settlement.totalDue > 0
                    ? Math.round((app.settlement.totalPaid / app.settlement.totalDue) * 100)
                    : 0;
                return (
                  <Link
                    key={app.id}
                    href={`/dashboard/applications/${app.id}`}
                    className="block p-4 active:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#075985]">
                          {app.applicationNumber}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                          {app.item?.name ?? "Belum ada barang"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {app.requestedDurationDays} hari · {formatDate(app.createdAt)}
                        </p>
                      </div>
                      <StatusBadge status={app.status} />
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        Qardh:{" "}
                        <strong className="text-slate-900">
                          {app.qardhAmount > 0 ? formatIDR(app.qardhAmount) : "-"}
                        </strong>
                      </span>
                      {app.settlement && (
                        <span className="text-amber-700 font-semibold">
                          Sisa {formatIDR(app.settlement.remainingAmount)}
                        </span>
                      )}
                    </div>
                    {app.settlement && (
                      <div className="mt-2">
                        <AnimatedProgressBar percent={paidPct} heightClass="h-1.5" />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>

            {/* Desktop Scannable Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">No. Pengajuan</th>
                    {isStaff && <th className="px-5 py-3">Nasabah</th>}
                    <th className="px-5 py-3">Barang Jaminan</th>
                    <th className="px-5 py-3">Qardh</th>
                    <th className="px-5 py-3">Sisa Kewajiban</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Tanggal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {apps.map((app) => (
                    <tr
                      key={app.id}
                      className="hover:bg-sky-50/40 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-semibold text-[#075985]">
                        <Link
                          href={`/dashboard/applications/${app.id}`}
                          className="hover:underline"
                        >
                          {app.applicationNumber}
                        </Link>
                      </td>
                      {isStaff && (
                        <td className="px-5 py-3.5 text-slate-700 font-medium">
                          {app.customer.name}
                        </td>
                      )}
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">
                          {app.item?.name ?? "Belum ada barang"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {app.item?.category ?? "-"} · {app.requestedDurationDays} hari
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {app.qardhAmount > 0 ? formatIDR(app.qardhAmount) : "-"}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 font-medium">
                        {app.settlement
                          ? formatIDR(app.settlement.remainingAmount)
                          : "-"}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={app.status} />
                      </td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs">
                        {formatDate(app.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AnimatedCard>
    </PageTransition>
  );
}
