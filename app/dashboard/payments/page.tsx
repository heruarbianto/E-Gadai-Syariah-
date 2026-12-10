"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDateTime, generateIdempotencyKey } from "@/app/lib/format";

interface PayableApp {
  id: string;
  applicationNumber: string;
  status: string;
  settlement: { remainingAmount: number; totalDue: number; totalPaid: number } | null;
}

interface PaymentRow {
  id: string;
  paymentNumber: string;
  type: string;
  amount: string | number;
  method: string;
  status: string;
  referenceNumber: string | null;
  createdAt: string;
  application: { applicationNumber: string; status: string };
}

export default function PaymentsPage() {
  const { hasAnyRole } = useAuth();
  const canVerify = hasAnyRole(["CASHIER", "ADMIN", "SUPER_ADMIN"]);

  const [form, setForm] = useState({
    applicationId: "",
    type: "OTHER",
    amount: "",
    method: "BANK_TRANSFER",
    referenceNumber: "",
  });
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchPayments = useCallback(async () => {
    const [appsRes, payRes] = await Promise.all([
      fetch("/api/v1/dashboard/applications?limit=100", { credentials: "include" }),
      fetch("/api/v1/payment", { credentials: "include" }),
    ]);

    const apps = appsRes.ok ? ((await appsRes.json()).applications ?? []) : [];
    const payable = (apps as PayableApp[]).filter((x) =>
      ["ACTIVE", "PARTIALLY_PAID", "DEFAULTED", "SETTLEMENT"].includes(x.status)
    );
    if (payable[0]) {
      setForm((prev) =>
        prev.applicationId
          ? prev
          : {
              ...prev,
              applicationId: payable[0].id,
              amount: payable[0].settlement
                ? String(payable[0].settlement.remainingAmount)
                : "",
            }
      );
    }

    const payments = payRes.ok ? ((await payRes.json()).payments ?? []) : [];
    return { payableApps: payable, payments: payments as PaymentRow[] };
  }, []);

  const { data, reload } = useAsyncData(fetchPayments, []);
  const payableApps = data?.payableApps ?? [];
  const payments = data?.payments ?? [];

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": generateIdempotencyKey(),
        },
        credentials: "include",
        body: JSON.stringify({
          action: "create",
          applicationId: form.applicationId,
          type: form.type,
          amount: Number(form.amount),
          method: form.method,
          referenceNumber: form.referenceNumber || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal mencatat pembayaran");
      setMsg({
        type: "success",
        text: `Pembayaran ${d.payment.paymentNumber} tercatat (PENDING) dan menunggu verifikasi kasir.`,
      });
      setForm((prev) => ({ ...prev, referenceNumber: "" }));
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal mencatat pembayaran" });
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (paymentId: string, status: "VERIFIED" | "REJECTED") => {
    setBusy(true);
    setMsg(null);
    let rejectionReason: string | undefined;
    if (status === "REJECTED") {
      rejectionReason = window.prompt("Alasan penolakan pembayaran:") ?? "";
      if (!rejectionReason.trim()) {
        setBusy(false);
        return;
      }
    }
    try {
      const res = await fetch("/api/v1/payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": generateIdempotencyKey(),
        },
        credentials: "include",
        body: JSON.stringify({ action: "verify", paymentId, status, rejectionReason }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal memverifikasi");
      setMsg({
        type: "success",
        text:
          status === "VERIFIED"
            ? d.isPaidOff
              ? "Pembayaran terverifikasi! Pinjaman kini LUNAS (PAID_OFF)."
              : "Pembayaran sebagian terverifikasi dan saldo diperbarui."
            : "Pembayaran ditolak.",
      });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal memverifikasi" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Pembayaran & Verifikasi Kasir"
        description="Pembayaran dialokasikan presisi (Decimal) ke Qardh/Ujrah/Admin dan baru mengurangi saldo setelah verifikasi kasir."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      {payableApps.length > 0 && (
        <AnimatedCard hoverLift={false} className="p-5 sm:p-6">
          <form onSubmit={handleCreatePayment} className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Catat / Ajukan Pembayaran</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <select
                required
                value={form.applicationId}
                onChange={(e) => {
                  const chosen = payableApps.find((a) => a.id === e.target.value);
                  setForm({
                    ...form,
                    applicationId: e.target.value,
                    amount: chosen?.settlement ? String(chosen.settlement.remainingAmount) : "",
                  });
                }}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                {payableApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationNumber} (Sisa {formatIDR(a.settlement?.remainingAmount ?? 0)})
                  </option>
                ))}
              </select>

              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="OTHER">Pelunasan Gabungan</option>
                <option value="PRINCIPAL">Pokok Qardh</option>
                <option value="UJRAH">Ujrah</option>
                <option value="ADMINISTRATIVE_FEE">Administrasi</option>
              </select>

              <input
                required
                type="number"
                min={1}
                placeholder="Nominal (Rp)"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />

              <select
                value={form.method}
                onChange={(e) => setForm({ ...form, method: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="BANK_TRANSFER">Transfer Bank</option>
                <option value="CASH">Tunai Loket</option>
                <option value="QRIS">QRIS</option>
              </select>

              <input
                placeholder="No. Referensi (Unik)"
                value={form.referenceNumber}
                onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {busy ? "Mengirim..." : "Catat Pembayaran"}
              </motion.button>
            </div>
          </form>
        </AnimatedCard>
      )}

      <AnimatedCard hoverLift={false} className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">Riwayat Pembayaran</h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Belum ada pembayaran.</div>
        ) : (
          <>
            {/* Mobile-first Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {payments.map((p) => (
                <div key={p.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#075985]">{p.paymentNumber}</p>
                      <p className="text-sm font-bold text-slate-900 mt-0.5">{formatIDR(p.amount)}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.application.applicationNumber} · {p.method} · {formatDateTime(p.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                  {canVerify && p.status === "PENDING" && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify(p.id, "VERIFIED")}
                        className="flex-1 rounded-lg bg-[#22C55E] py-1.5 text-xs font-bold text-white"
                      >
                        Verifikasi
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify(p.id, "REJECTED")}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">No. Pembayaran</th>
                    <th className="px-5 py-3">Pengajuan</th>
                    <th className="px-5 py-3">Alokasi</th>
                    <th className="px-5 py-3">Nominal</th>
                    <th className="px-5 py-3">Metode</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Waktu</th>
                    {canVerify && <th className="px-5 py-3 text-right">Aksi Kasir</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-sky-50/40">
                      <td className="px-5 py-3.5 font-semibold text-[#075985]">{p.paymentNumber}</td>
                      <td className="px-5 py-3.5">{p.application.applicationNumber}</td>
                      <td className="px-5 py-3.5 text-xs">{p.type}</td>
                      <td className="px-5 py-3.5 font-bold">{formatIDR(p.amount)}</td>
                      <td className="px-5 py-3.5 text-xs">{p.method}</td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">
                        {formatDateTime(p.createdAt)}
                      </td>
                      {canVerify && (
                        <td className="px-5 py-3.5 text-right space-x-2">
                          {p.status === "PENDING" && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleVerify(p.id, "VERIFIED")}
                                className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Verifikasi
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleVerify(p.id, "REJECTED")}
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Tolak
                              </button>
                            </>
                          )}
                        </td>
                      )}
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
