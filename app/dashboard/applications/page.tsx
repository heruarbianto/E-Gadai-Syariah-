"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Plus, Search, Eye, ChevronRight } from "lucide-react";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  StaggerContainer,
  StaggerItem,
  SPRING_SMOOTH,
} from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDate } from "@/app/lib/format";

interface ApplicationRow {
  id: string;
  applicationNumber: string;
  status: string;
  requestedDurationDays: number;
  qardhAmount: number;
  createdAt: string;
  branch: { name: string; code: string };
  customer: { name: string; email: string };
  item: { name: string; category: string; itemCode: string } | null;
  settlement: { remainingAmount: number } | null;
}

const QUICK_FILTERS = [
  { value: "", label: "Semua" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "UNDER_REVIEW", label: "Review" },
  { value: "WAITING_FOR_DELIVERY", label: "Antar Barang" },
  { value: "ACTIVE", label: "Aktif" },
  { value: "PAID_OFF", label: "Lunas" },
  { value: "COMPLETED", label: "Selesai" },
];

export default function ApplicationsListPage() {
  const { user, isStaff } = useAuth();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const fetchApps = useCallback(async () => {
    const qs = new URLSearchParams({ limit: "100" });
    if (statusFilter) qs.set("status", statusFilter);
    const res = await fetch(`/api/v1/dashboard/applications?${qs}`, {
      credentials: "include",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.applications ?? []) as ApplicationRow[];
  }, [statusFilter]);

  const { data, loading } = useAsyncData(fetchApps, [statusFilter]);
  const applications = data ?? [];

  const filtered = applications.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.applicationNumber.toLowerCase().includes(q) ||
      a.customer.name.toLowerCase().includes(q) ||
      (a.item?.name.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <PageTransition className="space-y-5">
      <PageHeader
        title="Pengajuan Gadai"
        description="Lacak setiap tahapan transaksi gadai syariah secara transparan."
        actions={
          !isStaff && user?.status === "ACTIVE" ? (
            <motion.div whileTap={{ scale: 0.96 }}>
              <Link
                href="/dashboard/applications/new"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95"
              >
                <Plus className="h-4 w-4" />
                Ajukan Gadai Baru
              </Link>
            </motion.div>
          ) : null
        }
      />

      {/* Search + Horizontal Swipeable Filter Pills */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor pengajuan, barang, atau nasabah..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm shadow-2xs focus:border-[#075985] focus:outline-none"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {QUICK_FILTERS.map((f) => {
            const active = statusFilter === f.value;
            return (
              <button
                key={f.label}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={`relative shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active ? "text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="apps-filter-pill"
                    transition={SPRING_SMOOTH}
                    className="absolute inset-0 rounded-full bg-[#075985]"
                  />
                )}
                <span className="relative z-10">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <AnimatedCard hoverLift={false} className="p-10 text-center text-sm text-slate-500">
          Tidak ada pengajuan yang sesuai filter.
        </AnimatedCard>
      ) : (
        <>
          {/* Mobile-First Cards */}
          <StaggerContainer className="space-y-3 md:hidden">
            {filtered.map((app) => (
              <StaggerItem key={app.id}>
                <Link
                  href={`/dashboard/applications/${app.id}`}
                  className="block rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#075985]">{app.applicationNumber}</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {app.item?.name ?? "Belum ada barang"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {app.branch.name} · {app.requestedDurationDays} hari
                      </p>
                    </div>
                    <StatusBadge status={app.status} />
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {app.qardhAmount > 0 ? formatIDR(app.qardhAmount) : "Menunggu taksiran"}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#0EA5A4]">
                      Detail <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              </StaggerItem>
            ))}
          </StaggerContainer>

          {/* Desktop Table */}
          <AnimatedCard hoverLift={false} className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">No. Pengajuan</th>
                  {isStaff && <th className="px-5 py-3">Nasabah</th>}
                  <th className="px-5 py-3">Barang</th>
                  <th className="px-5 py-3">Cabang</th>
                  <th className="px-5 py-3">Tenor</th>
                  <th className="px-5 py-3">Qardh</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((app) => (
                  <tr key={app.id} className="hover:bg-sky-50/40 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-[#075985]">
                      {app.applicationNumber}
                    </td>
                    {isStaff && (
                      <td className="px-5 py-3.5 font-medium text-slate-700">
                        {app.customer.name}
                      </td>
                    )}
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">
                        {app.item?.name ?? "Belum diisi"}
                      </p>
                      <p className="text-xs text-slate-500">{app.item?.category ?? "-"}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{app.branch.name}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {app.requestedDurationDays} hari
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {app.qardhAmount > 0 ? formatIDR(app.qardhAmount) : "-"}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={app.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDate(app.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/dashboard/applications/${app.id}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#075985] hover:bg-sky-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AnimatedCard>
        </>
      )}
    </PageTransition>
  );
}
