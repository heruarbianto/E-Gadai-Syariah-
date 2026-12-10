"use client";

import React, { useState, ReactNode } from "react";
import { MotionConfig, motion } from "framer-motion";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { CustomerBottomNav } from "./CustomerBottomNav";
import { useAuth } from "@/app/lib/auth-context";
import { EASE_SMOOTH } from "@/app/components/ui/Motion";

export function DashboardLayout({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { isStaff } = useAuth();

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen bg-[#F8FAFC]">
        <Sidebar
          open={sidebarOpen}
          collapsed={sidebarCollapsed}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />
        <div className="flex flex-1 flex-col min-w-0">
          <Header onMenuClick={() => setSidebarOpen(true)} />
          <main
            className={`flex-1 w-full mx-auto ${
              isStaff
                ? "p-4 sm:p-6 lg:p-8 max-w-[1440px]"
                : "px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-10 max-w-6xl"
            }`}
          >
            {children}
          </main>
        </div>
        <CustomerBottomNav />
      </div>
    </MotionConfig>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_SMOOTH }}
      className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
    >
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </motion.div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  accent = "primary",
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "primary" | "teal" | "green" | "amber" | "red";
  icon?: ReactNode;
}) {
  const accentMap: Record<string, { bar: string; iconBg: string; iconColor: string }> = {
    primary: {
      bar: "from-[#075985] to-[#0EA5A4]",
      iconBg: "bg-sky-50",
      iconColor: "text-[#075985]",
    },
    teal: {
      bar: "from-[#0EA5A4] to-teal-400",
      iconBg: "bg-teal-50",
      iconColor: "text-[#0EA5A4]",
    },
    green: {
      bar: "from-[#22C55E] to-emerald-400",
      iconBg: "bg-emerald-50",
      iconColor: "text-[#22C55E]",
    },
    amber: {
      bar: "from-[#F59E0B] to-amber-400",
      iconBg: "bg-amber-50",
      iconColor: "text-[#F59E0B]",
    },
    red: {
      bar: "from-red-500 to-rose-400",
      iconBg: "bg-red-50",
      iconColor: "text-red-600",
    },
  };

  const style = accentMap[accent];

  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ duration: 0.2, ease: EASE_SMOOTH }}
      className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-[0_12px_28px_-12px_rgba(7,89,133,0.18)] transition-shadow"
    >
      <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${style.bar}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
            {value}
          </p>
          {sublabel && (
            <p className="mt-1 text-xs text-slate-500 truncate">{sublabel}</p>
          )}
        </div>
        {icon && (
          <div className={`rounded-xl p-2.5 shrink-0 ${style.iconBg} ${style.iconColor}`}>
            {icon}
          </div>
        )}
      </div>
    </motion.div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styleMap: Record<string, string> = {
    DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
    SUBMITTED: "bg-sky-50 text-[#075985] border-sky-200",
    UNDER_REVIEW: "bg-teal-50 text-[#0EA5A4] border-teal-200",
    NEED_REVISION: "bg-amber-50 text-amber-800 border-amber-200",
    APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    WAITING_FOR_DELIVERY: "bg-amber-50 text-amber-800 border-amber-200",
    ITEM_RECEIVED: "bg-teal-50 text-teal-800 border-teal-200",
    AGREEMENT_SIGNED: "bg-sky-50 text-[#075985] border-sky-200",
    DISBURSED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    PARTIALLY_PAID: "bg-teal-50 text-teal-800 border-teal-200",
    PAID_OFF: "bg-green-100 text-green-800 border-green-300",
    COMPLETED: "bg-green-100 text-green-800 border-green-300",
    DEFAULTED: "bg-red-50 text-red-700 border-red-200",
    SETTLEMENT: "bg-orange-50 text-orange-800 border-orange-200",
    AUCTION: "bg-amber-100 text-amber-900 border-amber-300",
    REJECTED: "bg-red-50 text-red-700 border-red-200",
    EXPIRED: "bg-slate-200 text-slate-700 border-slate-300",
    CANCELLED: "bg-slate-200 text-slate-700 border-slate-300",
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    VERIFIED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
    OPEN: "bg-emerald-50 text-emerald-700 border-emerald-200",
    SCHEDULED: "bg-sky-50 text-[#075985] border-sky-200",
    CLOSED: "bg-slate-200 text-slate-700 border-slate-300",
    SIGNED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    GENERATED: "bg-sky-50 text-[#075985] border-sky-200",
    PRINTED: "bg-teal-50 text-teal-800 border-teal-200",
    STORED: "bg-teal-50 text-teal-800 border-teal-200",
    RELEASED: "bg-green-100 text-green-800 border-green-300",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap ${
        styleMap[status] ?? "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" />
      {status.replace(/_/g, " ")}
    </span>
  );
}
