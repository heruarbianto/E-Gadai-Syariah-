"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Bell, Menu, ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/lib/auth-context";

export function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const { user, isStaff } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    fetch("/api/v1/notification?unreadOnly=true&limit=1", {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted && typeof data?.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [user]);

  const initials = (user?.name || user?.email || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 backdrop-blur-xl px-4 sm:px-6 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <motion.button
          whileTap={{ scale: 0.92 }}
          type="button"
          onClick={onMenuClick}
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Buka navigasi"
        >
          <Menu className="h-5 w-5" />
        </motion.button>

        {/* Mobile Brand Badge for Customer */}
        <div className="flex items-center gap-2 lg:hidden">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#075985] to-[#0EA5A4] text-xs font-bold text-white shadow-xs">
            GS
          </div>
          <span className="text-sm font-bold text-[#075985] truncate">
            Gadaikan Syariah
          </span>
        </div>

        {/* Desktop Context Pill */}
        <div className="hidden lg:flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/70 px-3 py-1 text-xs font-semibold text-[#075985]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0EA5A4]" />
            {isStaff ? "Mode Operasional Desktop · Syariah Non-Riba" : "Portal Nasabah · Qardh wal Rahn"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <motion.div whileTap={{ scale: 0.92 }}>
          <Link
            href="/dashboard/notifications"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:border-[#0EA5A4] hover:text-[#075985] transition-colors"
            aria-label="Notifikasi"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-bold text-white shadow-xs ring-2 ring-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
        </motion.div>

        <Link
          href="/dashboard/profile"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 hover:border-[#075985]/40 hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#075985] to-[#0EA5A4] text-xs font-bold text-white">
            {initials}
          </div>
          <div className="hidden sm:block text-left">
            <p className="text-xs font-semibold text-slate-900 leading-tight max-w-36 truncate">
              {user?.name || user?.email || "Memuat..."}
            </p>
            <p className="text-[10px] font-medium text-[#0EA5A4] leading-tight">
              {user?.primaryRole ?? ""}
            </p>
          </div>
        </Link>
      </div>
    </header>
  );
}
