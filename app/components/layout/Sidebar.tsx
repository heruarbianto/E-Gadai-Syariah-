"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  FileText,
  ClipboardCheck,
  Scale,
  CheckCircle2,
  Package,
  FileSignature,
  Wallet,
  CreditCard,
  ShieldCheck,
  Gavel,
  BookOpen,
  Bell,
  Users,
  Settings,
  UserCircle,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/app/lib/auth-context";
import { SPRING_SMOOTH, EASE_SMOOTH } from "@/app/components/ui/Motion";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  roles?: string[];
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, group: "Utama" },
  {
    label: "Pengajuan Gadai",
    href: "/dashboard/applications",
    icon: FileText,
    group: "Alur Gadai",
    roles: ["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Review & KYC",
    href: "/dashboard/review",
    icon: ClipboardCheck,
    group: "Alur Gadai",
    roles: ["STAFF", "APPRAISER", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Taksiran Barang",
    href: "/dashboard/valuation",
    icon: Scale,
    group: "Alur Gadai",
    roles: ["APPRAISER", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Persetujuan",
    href: "/dashboard/approval",
    icon: CheckCircle2,
    group: "Alur Gadai",
    roles: ["ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Gudang & Terima",
    href: "/dashboard/handover",
    icon: Package,
    group: "Operasional",
    roles: ["WAREHOUSE", "STAFF", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Akad & TTD",
    href: "/dashboard/agreement",
    icon: FileSignature,
    group: "Operasional",
    roles: ["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Pencairan Dana",
    href: "/dashboard/disbursement",
    icon: Wallet,
    group: "Keuangan",
    roles: ["CASHIER", "ADMIN", "SUPER_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "Pembayaran",
    href: "/dashboard/payments",
    icon: CreditCard,
    group: "Keuangan",
    roles: ["CUSTOMER", "CASHIER", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Pelunasan & Lepas",
    href: "/dashboard/settlement",
    icon: ShieldCheck,
    group: "Operasional",
    roles: ["WAREHOUSE", "CASHIER", "STAFF", "ADMIN", "SUPER_ADMIN", "AUCTION_ADMIN"],
  },
  {
    label: "Lelang Syariah",
    href: "/dashboard/auction",
    icon: Gavel,
    group: "Lelang",
    roles: ["CUSTOMER", "AUCTION_ADMIN", "WAREHOUSE", "CASHIER", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Akuntansi & Kas",
    href: "/dashboard/accounting",
    icon: BookOpen,
    group: "Keuangan",
    roles: ["ACCOUNTANT", "ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Pengguna & RBAC",
    href: "/dashboard/users",
    icon: Users,
    group: "Administrasi",
    roles: ["ADMIN", "SUPER_ADMIN"],
  },
  {
    label: "Tarif & Scheduler",
    href: "/dashboard/settings",
    icon: Settings,
    group: "Administrasi",
    roles: ["ADMIN", "SUPER_ADMIN", "ACCOUNTANT"],
  },
  { label: "Notifikasi", href: "/dashboard/notifications", icon: Bell, group: "Akun" },
  { label: "Profil & KYC", href: "/dashboard/profile", icon: UserCircle, group: "Akun" },
];

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin Cabang",
  STAFF: "Staff Loket",
  APPRAISER: "Penilai",
  CASHIER: "Kasir",
  WAREHOUSE: "Gudang",
  AUCTION_ADMIN: "Admin Lelang",
  ACCOUNTANT: "Akuntan",
  CUSTOMER: "Nasabah",
};

export function Sidebar({
  open,
  collapsed,
  onClose,
  onToggleCollapse,
}: {
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isStaff, logout } = useAuth();

  const userRoles = user?.roles?.map((r) => r.role) ?? [];
  const filteredNav = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.some((r) => userRoles.includes(r))
  );

  // Group items cleanly for desktop admin view
  const grouped = filteredNav.reduce<Record<string, NavItem[]>>((acc, item) => {
    const key = isStaff ? item.group : "Menu";
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  const handleLogout = async () => {
    await logout();
    router.push("/auth/login");
  };

  const sidebarContent = (
    <div
      className={`flex h-full flex-col ${
        isStaff
          ? "bg-gradient-to-b from-[#075985] via-[#074E74] to-[#083B57] text-white"
          : "bg-white text-slate-800 border-r border-slate-200/80"
      }`}
    >
      {/* Brand Header */}
      <div
        className={`flex h-16 items-center justify-between px-4 border-b ${
          isStaff ? "border-white/10" : "border-slate-100"
        }`}
      >
        <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold text-sm shadow-sm ${
              isStaff
                ? "bg-gradient-to-br from-[#0EA5A4] to-[#22C55E] text-white"
                : "bg-gradient-to-br from-[#075985] to-[#0EA5A4] text-white"
            }`}
          >
            GS
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p
                className={`text-sm font-bold leading-tight truncate ${
                  isStaff ? "text-white" : "text-[#075985]"
                }`}
              >
                Gadaikan Syariah
              </p>
              <p
                className={`text-[10px] font-medium truncate ${
                  isStaff ? "text-teal-200" : "text-[#0EA5A4]"
                }`}
              >
                {isStaff ? "Operational Console" : "Non-Riba · Qardh & Rahn"}
              </p>
            </div>
          )}
        </Link>

        {isStaff && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex rounded-lg p-1.5 text-sky-100/80 hover:bg-white/10 hover:text-white transition-colors"
            title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className={`rounded-lg p-1.5 lg:hidden ${
            isStaff ? "text-white/80 hover:bg-white/10" : "text-slate-500 hover:bg-slate-100"
          }`}
          aria-label="Tutup navigasi"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {Object.entries(grouped).map(([groupName, items]) => (
          <div key={groupName} className="space-y-1">
            {isStaff && !collapsed && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-sky-200/70">
                {groupName}
              </p>
            )}
            {items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  title={collapsed ? item.label : undefined}
                  className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? isStaff
                        ? "text-white"
                        : "text-white"
                      : isStaff
                        ? "text-sky-100/85 hover:bg-white/10 hover:text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-[#075985]"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={SPRING_SMOOTH}
                      className={`absolute inset-0 rounded-xl ${
                        isStaff
                          ? "bg-gradient-to-r from-[#0EA5A4] to-[#0EA5A4]/80 shadow-md shadow-teal-950/30"
                          : "bg-gradient-to-r from-[#075985] to-[#0EA5A4] shadow-sm shadow-sky-900/20"
                      }`}
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <span className="relative z-10 truncate">{item.label}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer User Card + Logout */}
      <div
        className={`p-3 border-t space-y-2.5 ${
          isStaff ? "border-white/10" : "border-slate-100"
        }`}
      >
        {user && !collapsed && (
          <div
            className={`rounded-xl p-3 ${
              isStaff
                ? "bg-white/10 border border-white/10"
                : "bg-[#F8FAFC] border border-slate-200/80"
            }`}
          >
            <div className="flex items-center gap-2">
              <Sparkles
                className={`h-3.5 w-3.5 shrink-0 ${
                  isStaff ? "text-[#F59E0B]" : "text-[#0EA5A4]"
                }`}
              />
              <p
                className={`text-xs font-semibold truncate ${
                  isStaff ? "text-white" : "text-slate-900"
                }`}
              >
                {user.name || user.email}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between gap-1">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  isStaff
                    ? "bg-white/15 text-teal-100"
                    : "bg-[#0EA5A4]/15 text-[#075985]"
                }`}
              >
                {ROLE_LABELS[user.primaryRole] ?? user.primaryRole}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  user.status === "ACTIVE"
                    ? isStaff
                      ? "bg-[#22C55E]/25 text-emerald-200"
                      : "bg-[#22C55E]/15 text-emerald-700"
                    : "bg-[#F59E0B]/25 text-amber-200"
                }`}
              >
                {user.status}
              </span>
            </div>
          </div>
        )}

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={handleLogout}
          title="Keluar"
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
            isStaff
              ? "bg-white/10 text-sky-100 hover:bg-red-500/80 hover:text-white"
              : "border border-slate-200 text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Keluar</span>}
        </motion.button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Drawer */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
              onClick={onClose}
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.26, ease: EASE_SMOOTH }}
              className="fixed inset-y-0 left-0 z-50 w-72 lg:hidden shadow-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Desktop Sticky Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 264 }}
        transition={{ duration: 0.25, ease: EASE_SMOOTH }}
        className="hidden lg:block shrink-0 sticky top-0 h-screen overflow-hidden z-30 shadow-sm"
      >
        {sidebarContent}
      </motion.aside>
    </>
  );
}
