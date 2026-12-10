"use client";

import React, { useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  StaggerContainer,
  StaggerItem,
} from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatDateTime } from "@/app/lib/format";
import { CheckCheck, Bell } from "lucide-react";

interface NotifRow {
  id: string;
  type: string;
  title: string;
  message: string;
  status: string;
  readAt: string | null;
  createdAt: string;
}

export default function NotificationsPage() {
  const fetchNotifs = useCallback(async () => {
    const res = await fetch("/api/v1/notification?limit=50", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.notifications ?? []) as NotifRow[];
  }, []);

  const { data, loading, reload } = useAsyncData(fetchNotifs, []);
  const notifications = data ?? [];

  const markAllRead = async () => {
    await fetch("/api/v1/notification", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "mark-all-read" }),
    });
    reload();
  };

  const markRead = async (notificationId: string) => {
    await fetch("/api/v1/notification", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ notificationId }),
    });
    reload();
  };

  return (
    <PageTransition className="space-y-6 max-w-4xl">
      <PageHeader
        title="Notifikasi Sistem"
        description="Pemberitahuan otomatis dari seluruh tahapan pengajuan, pencairan, jatuh tempo, dan lelang."
        actions={
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
          >
            <CheckCheck className="h-4 w-4 text-[#0EA5A4]" />
            Tandai Semua Dibaca
          </motion.button>
        }
      />

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <AnimatedCard hoverLift={false} className="p-10 text-center">
          <Bell className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-600">Belum ada notifikasi.</p>
        </AnimatedCard>
      ) : (
        <StaggerContainer className="space-y-3">
          {notifications.map((n) => (
            <StaggerItem key={n.id}>
              <div
                onClick={() => !n.readAt && markRead(n.id)}
                className={`rounded-2xl border p-4 cursor-pointer transition-all ${
                  n.readAt
                    ? "border-slate-200 bg-white"
                    : "border-sky-200 bg-sky-50/60 hover:bg-sky-50 shadow-2xs"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{n.title}</p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{n.message}</p>
                    <p className="mt-2 text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={n.readAt ? "COMPLETED" : "PENDING"} />
                </div>
              </div>
            </StaggerItem>
          ))}
        </StaggerContainer>
      )}
    </PageTransition>
  );
}
