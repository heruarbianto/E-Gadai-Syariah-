"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  FileText,
  Plus,
  CreditCard,
  UserCircle,
} from "lucide-react";
import { useAuth } from "@/app/lib/auth-context";
import { SPRING_SMOOTH } from "@/app/components/ui/Motion";

const CUSTOMER_TABS = [
  { label: "Beranda", href: "/dashboard", icon: LayoutDashboard, exact: true },
  { label: "Gadai", href: "/dashboard/applications", icon: FileText },
  { label: "Ajukan", href: "/dashboard/applications/new", icon: Plus, fab: true },
  { label: "Bayar", href: "/dashboard/payments", icon: CreditCard },
  { label: "Profil", href: "/dashboard/profile", icon: UserCircle },
];

export function CustomerBottomNav() {
  const pathname = usePathname();
  const { user, isStaff } = useAuth();

  if (isStaff) return null;

  return (
    <nav
      aria-label="Navigasi Nasabah Mobile"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden no-print px-3 pb-3 pt-1 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-slate-200/80 bg-white/95 backdrop-blur-xl shadow-[0_10px_35px_-10px_rgba(7,89,133,0.28)] px-2 py-1.5">
        <div className="grid grid-cols-5 items-center">
          {CUSTOMER_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.exact
              ? pathname === tab.href
              : pathname === tab.href ||
                (tab.href === "/dashboard/applications" &&
                  pathname.startsWith("/dashboard/applications/") &&
                  pathname !== "/dashboard/applications/new");

            if (tab.fab) {
              const canApply = user?.status === "ACTIVE";
              return (
                <div key={tab.href} className="flex justify-center -mt-6">
                  <motion.div whileTap={{ scale: 0.92 }} whileHover={{ scale: 1.05 }}>
                    <Link
                      href={canApply ? tab.href : "/dashboard/profile"}
                      className="flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-[#075985] to-[#0EA5A4] text-white shadow-[0_10px_22px_-5px_rgba(7,89,133,0.6)] ring-4 ring-white"
                      aria-label="Ajukan Gadai Baru"
                    >
                      <Icon className="h-6 w-6 stroke-[2.5]" />
                    </Link>
                  </motion.div>
                </div>
              );
            }

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className="relative flex flex-col items-center justify-center py-1.5 rounded-xl"
              >
                {isActive && (
                  <motion.span
                    layoutId="customer-bottom-active"
                    transition={SPRING_SMOOTH}
                    className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-sky-50"
                  />
                )}
                <motion.div
                  whileTap={{ scale: 0.9 }}
                  className={`relative z-10 flex flex-col items-center gap-0.5 ${
                    isActive ? "text-[#075985]" : "text-slate-400"
                  }`}
                >
                  <Icon className={`h-5 w-5 ${isActive ? "stroke-[2.3]" : "stroke-[1.9]"}`} />
                  <span className="text-[10px] font-semibold tracking-tight">
                    {tab.label}
                  </span>
                </motion.div>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
