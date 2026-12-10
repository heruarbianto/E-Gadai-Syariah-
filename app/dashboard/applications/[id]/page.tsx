"use client";

import React, { useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  AnimatedProgressBar,
  FeedbackBanner,
} from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDate, formatDateTime } from "@/app/lib/format";
import { FileSignature, ArrowLeft, ShieldCheck } from "lucide-react";

interface ApplicationDetail {
  id: string;
  applicationNumber: string;
  status: string;
  requestedDurationDays: number;
  arrivalDeadline: string | null;
  rejectionReason: string | null;
  notes: string | null;
  createdAt: string;
  branch: { id: string; name: string; code: string; address: string | null };
  customer: {
    id: string;
    email: string;
    phone: string;
    profile: { fullName: string; nik: string | null } | null;
  };
  item: {
    id: string;
    itemCode: string;
    name: string;
    category: string;
    brand: string | null;
    model: string | null;
    serialNumber: string | null;
    condition: string | null;
    status: string;
    photos: Array<{ id: string; type: string; fileUrl: string }>;
    storageAssignment: { location: { code: string; name: string } } | null;
  } | null;
  handover: {
    id: string;
    customerConfirmed: boolean;
    operatorConfirmed: boolean;
    receivedAt: string;
  } | null;
  agreement: {
    id: string;
    agreementNumber: string;
    status: string;
    qardhAmount: string;
    ujrahAmount: string;
    administrativeFee: string;
    totalRepaymentAmount: string;
    startDate: string;
    maturityDate: string;
    signatures: Array<{ id: string; partyType: string; signerName: string; signedAt: string | null }>;
  } | null;
  settlement: {
    principalDue: string;
    ujrahDue: string;
    administrativeDue: string;
    totalDue: string;
    totalPaid: string;
    remainingAmount: string;
    settledAt: string | null;
  } | null;
  statusHistories: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    notes: string | null;
    createdAt: string;
  }>;
}

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const appId = params?.id;
  const { user } = useAuth();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!appId) return null;
    const res = await fetch(`/api/v1/pawn/${appId}`, { credentials: "include" });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.application ?? null) as ApplicationDetail | null;
  }, [appId]);

  const { data: app, loading, reload } = useAsyncData(fetchDetail, [appId]);

  const confirmHandover = async () => {
    if (!app?.handover) return;
    setFeedback(null);
    const res = await fetch("/api/v1/handover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "confirm", handoverId: app.handover.id }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback({ type: "success", text: "Serah terima barang berhasil dikonfirmasi." });
      reload();
    } else {
      setFeedback({ type: "error", text: data.message || "Gagal mengonfirmasi serah terima" });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 animate-pulse rounded-2xl bg-white border border-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (!app) {
    return (
      <AnimatedCard hoverLift={false} className="p-10 text-center">
        <p className="text-sm text-slate-600">Pengajuan tidak ditemukan.</p>
        <Link href="/dashboard/applications" className="mt-3 inline-block text-sm font-semibold text-[#075985]">
          Kembali ke daftar
        </Link>
      </AnimatedCard>
    );
  }

  const isCustomerOwner = user?.id === app.customer.id;
  const paidPct =
    app.settlement && Number(app.settlement.totalDue) > 0
      ? Math.round((Number(app.settlement.totalPaid) / Number(app.settlement.totalDue)) * 100)
      : 0;

  return (
    <PageTransition className="space-y-6">
      <Link
        href="/dashboard/applications"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#075985] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Kembali ke Daftar Pengajuan
      </Link>

      <PageHeader
        title={`Pengajuan ${app.applicationNumber}`}
        description={`Cabang ${app.branch.name} · Tenor ${app.requestedDurationDays} hari · Nasabah ${app.customer.profile?.fullName || app.customer.email}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={app.status} />
            {app.agreement && (
              <Link
                href={`/agreement/${app.agreement.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-4 py-2 text-xs font-semibold text-white shadow-sm"
              >
                <FileSignature className="h-4 w-4" />
                Lihat &amp; Cetak Akad
              </Link>
            )}
          </div>
        }
      />

      <FeedbackBanner
        message={feedback?.text ?? null}
        type={feedback?.type ?? "info"}
        onClose={() => setFeedback(null)}
      />

      {app.handover && isCustomerOwner && !app.handover.customerConfirmed && (
        <AnimatedCard hoverLift={false} className="border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-sm text-amber-900 font-medium">
            Barang Anda telah diterima di gudang cabang. Konfirmasikan serah terima agar akad segera diterbitkan.
          </p>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={confirmHandover}
            className="rounded-xl bg-[#075985] px-4 py-2 text-xs font-bold text-white"
          >
            Konfirmasi Serah Terima
          </motion.button>
        </AnimatedCard>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {app.item && (
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Barang Jaminan (Marhun)</h2>
                <StatusBadge status={app.item.status} />
              </div>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Nama Barang</dt>
                  <dd className="font-semibold text-slate-900">{app.item.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Kode / Kategori</dt>
                  <dd className="font-medium text-slate-800">
                    {app.item.itemCode} · {app.item.category}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Merek / Model</dt>
                  <dd className="text-slate-800">
                    {app.item.brand || "-"} {app.item.model || ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Lokasi Gudang</dt>
                  <dd className="text-slate-800">
                    {app.item.storageAssignment
                      ? `${app.item.storageAssignment.location.code} (${app.item.storageAssignment.location.name})`
                      : "Belum disimpan"}
                  </dd>
                </div>
              </dl>

              {app.item.photos.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-slate-600 mb-2">Dokumentasi Foto</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {app.item.photos.map((photo) => (
                      <a
                        key={photo.id}
                        href={`/api/v1/pawn/photos/${photo.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="group overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] p-2.5 text-center hover:border-[#0EA5A4] transition-colors"
                      >
                        <p className="text-[11px] font-bold text-[#075985]">{photo.type}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5 group-hover:text-[#0EA5A4]">
                          Buka Foto Privat
                        </p>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </AnimatedCard>
          )}

          {app.agreement && (
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Snapshot Akad ({app.agreement.agreementNumber})
                </h2>
                <StatusBadge status={app.agreement.status} />
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="rounded-xl bg-[#F8FAFC] p-3">
                  <dt className="text-[11px] text-slate-500">Pokok Qardh</dt>
                  <dd className="mt-1 font-bold text-slate-900">{formatIDR(app.agreement.qardhAmount)}</dd>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] p-3">
                  <dt className="text-[11px] text-slate-500">Ujrah</dt>
                  <dd className="mt-1 font-bold text-slate-800">{formatIDR(app.agreement.ujrahAmount)}</dd>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] p-3">
                  <dt className="text-[11px] text-slate-500">Administrasi</dt>
                  <dd className="mt-1 font-bold text-slate-800">{formatIDR(app.agreement.administrativeFee)}</dd>
                </div>
                <div className="rounded-xl bg-sky-50 p-3">
                  <dt className="text-[11px] text-[#075985] font-semibold">Total Kewajiban</dt>
                  <dd className="mt-1 font-bold text-[#075985]">{formatIDR(app.agreement.totalRepaymentAmount)}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                <span>Mulai: {formatDate(app.agreement.startDate)}</span>
                <span>Jatuh Tempo: {formatDate(app.agreement.maturityDate)}</span>
                <span>
                  TTD: {app.agreement.signatures.map((s) => s.partyType).join(", ") || "Belum ada"}
                </span>
              </div>
            </AnimatedCard>
          )}

          {app.settlement && (
            <AnimatedCard hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Progres Pelunasan</h2>
                <span className="text-xs font-bold text-[#0EA5A4]">{paidPct}% Terbayar</span>
              </div>
              <AnimatedProgressBar
                percent={paidPct}
                colorClass="bg-gradient-to-r from-[#075985] via-[#0EA5A4] to-[#22C55E]"
              />
              <div className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-[11px] text-slate-500">Total Tagihan</p>
                  <p className="font-bold text-slate-900">{formatIDR(app.settlement.totalDue)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Terbayar</p>
                  <p className="font-bold text-[#22C55E]">{formatIDR(app.settlement.totalPaid)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Sisa</p>
                  <p className="font-bold text-[#F59E0B]">{formatIDR(app.settlement.remainingAmount)}</p>
                </div>
              </div>
            </AnimatedCard>
          )}
        </div>

        {/* Status Machine Timeline */}
        <AnimatedCard hoverLift={false} className="p-5 sm:p-6 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="h-5 w-5 text-[#0EA5A4]" />
            <h2 className="text-base font-bold text-slate-900">Perjalanan Status</h2>
          </div>
          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
            {app.statusHistories.map((h) => (
              <li key={h.id} className="ml-4">
                <span className="absolute -left-[9px] mt-1 h-4 w-4 rounded-full border-2 border-white bg-gradient-to-br from-[#075985] to-[#0EA5A4] shadow-xs" />
                <StatusBadge status={h.toStatus} />
                {h.notes && <p className="mt-1 text-xs text-slate-700 leading-relaxed">{h.notes}</p>}
                <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(h.createdAt)}</p>
              </li>
            ))}
          </ol>
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}
