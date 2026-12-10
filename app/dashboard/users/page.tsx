"use client";

import React, { useState, useCallback } from "react";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";

interface UserRow {
  id: string;
  email: string;
  phone: string;
  status: string;
  profile: { fullName: string; nik: string | null } | null;
  roles: Array<{ role: string; branch: { code: string; name: string } | null }>;
}

export default function UsersManagementPage() {
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchUsers = useCallback(async () => {
    const res = await fetch("/api/v1/admin/users", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.users ?? []) as UserRow[];
  }, []);

  const { data, reload } = useAsyncData(fetchUsers, []);
  const users = data ?? [];

  const toggleStatus = async (userId: string, status: string) => {
    setMsg(null);
    const res = await fetch("/api/v1/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId, status }),
    });
    if (res.ok) {
      setMsg({ type: "success", text: `Status pengguna diperbarui ke ${status}.` });
      reload();
    } else {
      setMsg({ type: "error", text: "Gagal memperbarui status pengguna." });
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Manajemen Pengguna & Hak Akses (RBAC)"
        description="Kontrol role assignment dan cakupan cabang seluruh akun pada platform."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <AnimatedCard hoverLift={false} className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">Nama &amp; Email</th>
              <th className="px-5 py-3">Telepon</th>
              <th className="px-5 py-3">Role &amp; Cabang</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-sky-50/30">
                <td className="px-5 py-3.5">
                  <p className="font-semibold text-slate-900">{u.profile?.fullName || "-"}</p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </td>
                <td className="px-5 py-3.5 text-slate-600">{u.phone}</td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-wrap gap-1.5">
                    {u.roles.map((r, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#075985]"
                      >
                        {r.role}
                        {r.branch ? ` (${r.branch.code})` : ""}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={u.status} />
                </td>
                <td className="px-5 py-3.5 text-right">
                  {u.status !== "ACTIVE" ? (
                    <button
                      type="button"
                      onClick={() => toggleStatus(u.id, "ACTIVE")}
                      className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Aktifkan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleStatus(u.id, "SUSPENDED")}
                      className="rounded-lg bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Tangguhkan
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AnimatedCard>
    </PageTransition>
  );
}
