"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import {
  PageTransition,
  AnimatedCard,
  AnimatedProgressBar,
  FeedbackBanner,
} from "@/app/components/ui/Motion";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatDate } from "@/app/lib/format";

interface DeliveryApp {
  id: string;
  applicationNumber: string;
  status: string;
  arrivalDeadline: string | null;
  customer: { email: string; profile?: { fullName: string } | null };
  item: { id: string; itemCode: string; name: string; category: string } | null;
}

interface StorageLoc {
  id: string;
  code: string;
  name: string;
  capacity: number | null;
  occupied: number;
}

export default function HandoverWarehousePage() {
  const [selectedId, setSelectedId] = useState("");
  const [condition, setCondition] = useState("GOOD");
  const [storageLocationId, setStorageLocationId] = useState("");
  const [description, setDescription] = useState("");
  const [customerConfirmed, setCustomerConfirmed] = useState(true);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchWarehouse = useCallback(async () => {
    const [appRes, locRes] = await Promise.all([
      fetch("/api/v1/pawn?status=WAITING_FOR_DELIVERY", { credentials: "include" }),
      fetch("/api/v1/storage-locations", { credentials: "include" }),
    ]);
    const apps = appRes.ok ? ((await appRes.json()).applications ?? []) : [];
    const locations: StorageLoc[] = locRes.ok ? ((await locRes.json()).locations ?? []) : [];
    if (locations[0]) setStorageLocationId((cur) => cur || locations[0].id);
    return { apps: apps as DeliveryApp[], locations };
  }, []);

  const { data, reload } = useAsyncData(fetchWarehouse, []);
  const apps = data?.apps ?? [];
  const locations = data?.locations ?? [];

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !storageLocationId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v1/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "receive",
          applicationId: selectedId,
          condition,
          description: description || undefined,
          storageLocationId,
          customerConfirmed,
          photos: [],
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Gagal mencatat serah terima");
      setMsg({
        type: "success",
        text: "Barang diterima, diinspeksi, dan disimpan di gudang (ITEM_RECEIVED).",
      });
      setSelectedId("");
      setDescription("");
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Gagal memproses" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Gudang, Inspeksi Masuk & Serah Terima"
        description="Pemeriksaan fisik barang jaminan, serah terima dua pihak, dan penempatan slot rak gudang."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnimatedCard hoverLift={false} className="lg:col-span-7 p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Menunggu Pengantaran Barang ({apps.length})
          </h2>
          {apps.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Tidak ada pengajuan berstatus WAITING_FOR_DELIVERY.
            </p>
          ) : (
            apps.map((app) => (
              <div
                key={app.id}
                className={`flex items-center justify-between rounded-xl border p-4 transition-colors ${
                  selectedId === app.id ? "border-[#075985] bg-sky-50/50" : "border-slate-200"
                }`}
              >
                <div>
                  <p className="font-bold text-sm text-[#075985]">{app.applicationNumber}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {app.item?.name} · {app.customer.profile?.fullName || app.customer.email}
                  </p>
                  <p className="text-[11px] font-semibold text-amber-700 mt-0.5">
                    Batas antar: {formatDate(app.arrivalDeadline)}
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => setSelectedId(app.id)}
                  className="rounded-xl bg-[#0EA5A4] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
                >
                  Proses Terima
                </motion.button>
              </div>
            ))
          )}
        </AnimatedCard>

        <AnimatedCard hoverLift={false} className="lg:col-span-5 p-6 h-fit">
          <form onSubmit={handleReceive} className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Form Inspeksi &amp; Penempatan</h2>
            {!selectedId ? (
              <p className="text-sm text-slate-500">
                Pilih pengajuan di sebelah kiri saat nasabah menyerahkan barang.
              </p>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kondisi Fisik Saat Inspeksi *
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  >
                    <option value="NEW">NEW (Baru)</option>
                    <option value="LIKE_NEW">LIKE_NEW (Seperti Baru)</option>
                    <option value="GOOD">GOOD (Baik)</option>
                    <option value="FAIR">FAIR (Cukup)</option>
                    <option value="POOR">POOR (Kurang)</option>
                    <option value="DAMAGED">DAMAGED (Rusak)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Slot Rak Gudang *
                  </label>
                  <select
                    required
                    value={storageLocationId}
                    onChange={(e) => setStorageLocationId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {loc.name} ({loc.occupied}/{loc.capacity ?? "∞"})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Inspeksi Fisik
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={customerConfirmed}
                    onChange={(e) => setCustomerConfirmed(e.target.checked)}
                  />
                  Nasabah hadir langsung &amp; mengonfirmasi serah terima
                </label>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {busy ? "Menyimpan..." : "Simpan Inspeksi & Tempatkan di Gudang"}
                </motion.button>
              </>
            )}
          </form>
        </AnimatedCard>
      </div>

      {/* Rack Occupancy Grid */}
      <AnimatedCard hoverLift={false} className="p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Okupansi Lokasi Gudang Cabang</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {locations.map((loc) => {
            const pct = loc.capacity ? Math.round((loc.occupied / loc.capacity) * 100) : 0;
            return (
              <div
                key={loc.id}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-[#075985]">{loc.code}</span>
                  <StatusBadge status="ACTIVE" />
                </div>
                <p className="text-sm font-semibold text-slate-900">{loc.name}</p>
                <AnimatedProgressBar percent={pct} heightClass="h-2" />
                <p className="text-[11px] text-slate-500">
                  Terisi {loc.occupied} / {loc.capacity ?? "∞"} slot ({pct}%)
                </p>
              </div>
            );
          })}
        </div>
      </AnimatedCard>
    </PageTransition>
  );
}
