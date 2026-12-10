"use client";

import React, { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { PageHeader, StatusBadge } from "@/app/components/layout";
import { PageTransition, AnimatedCard, FeedbackBanner } from "@/app/components/ui/Motion";
import { useAuth } from "@/app/lib/auth-context";
import { useAsyncData } from "@/app/lib/use-async-data";
import { formatIDR, formatDateTime, generateIdempotencyKey } from "@/app/lib/format";
import { Gavel } from "lucide-react";

interface AuctionRow {
  id: string;
  auctionNumber: string;
  title: string;
  status: string;
  startAt: string;
  endAt: string;
  items: Array<{
    id: string;
    startingPrice: string;
    reservePrice: string | null;
    finalPrice: string | null;
    item: { id: string; itemCode: string; name: string; category: string };
    bids: Array<{ id: string; amount: string; status: string }>;
    settlement: {
      id: string;
      winningAmount: string;
      status: string;
      paymentStatus: string;
      deliveryStatus: string;
    } | null;
  }>;
}

export default function AuctionPage() {
  const { hasAnyRole } = useAuth();
  const isAuctionManager = hasAnyRole(["AUCTION_ADMIN", "ADMIN", "SUPER_ADMIN"]);
  const canDeliver = hasAnyRole(["AUCTION_ADMIN", "WAREHOUSE", "ADMIN", "SUPER_ADMIN"]);
  const canVerifyPay = hasAnyRole(["AUCTION_ADMIN", "CASHIER", "ADMIN", "SUPER_ADMIN"]);

  const [bidAmounts, setBidAmounts] = useState<Record<string, string>>({});
  const [createForm, setCreateForm] = useState({ title: "", startAt: "", endAt: "" });
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchAuctions = useCallback(async () => {
    const res = await fetch("/api/v1/auction", { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.auctions ?? []) as AuctionRow[];
  }, []);

  const { data, reload } = useAsyncData(fetchAuctions, []);
  const auctions = data ?? [];

  const callAuctionApi = async (payload: Record<string, unknown>, idempotent = false) => {
    setBusy(true);
    setMsg(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idempotent) headers["Idempotency-Key"] = generateIdempotencyKey();

      const res = await fetch("/api/v1/auction", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Operasi lelang gagal");
      setMsg({ type: "success", text: "Operasi lelang berhasil diproses." });
      reload();
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Operasi lelang gagal" });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    await callAuctionApi({
      action: "create",
      title: createForm.title,
      startAt: new Date(createForm.startAt).toISOString(),
      endAt: new Date(createForm.endAt).toISOString(),
    });
    setCreateForm({ title: "", startAt: "", endAt: "" });
  };

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title="Lelang Syariah (Auction Lifecycle)"
        description="Penawaran transparan dengan notifikasi outbid otomatis, perhitungan surplus hak nasabah, serta serah terima terverifikasi."
      />

      <FeedbackBanner
        message={msg?.text ?? null}
        type={msg?.type ?? "info"}
        onClose={() => setMsg(null)}
      />

      {isAuctionManager && (
        <AnimatedCard hoverLift={false} className="p-6">
          <form onSubmit={handleCreateAuction} className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Buat Sesi Lelang Baru</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                placeholder="Judul Sesi Lelang"
                value={createForm.title}
                onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                required
                type="datetime-local"
                value={createForm.startAt}
                onChange={(e) => setCreateForm({ ...createForm, startAt: e.target.value })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                required
                type="datetime-local"
                value={createForm.endAt}
                onChange={(e) => setCreateForm({ ...createForm, endAt: e.target.value })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#075985] px-5 py-2.5 text-sm font-bold text-white"
              >
                Buat Sesi Lelang
              </motion.button>
            </div>
          </form>
        </AnimatedCard>
      )}

      {auctions.length === 0 ? (
        <AnimatedCard hoverLift={false} className="p-10 text-center">
          <Gavel className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            Belum ada sesi lelang yang sedang berlangsung
          </p>
        </AnimatedCard>
      ) : (
        <div className="space-y-5">
          {auctions.map((auc) => (
            <AnimatedCard key={auc.id} hoverLift={false} className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#075985]">
                      {auc.title} ({auc.auctionNumber})
                    </h3>
                    <StatusBadge status={auc.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {formatDateTime(auc.startAt)} s.d. {formatDateTime(auc.endAt)}
                  </p>
                </div>
                {isAuctionManager && (
                  <div className="flex gap-2">
                    {auc.status === "SCHEDULED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAuctionApi({ action: "open", auctionId: auc.id })}
                        className="rounded-xl bg-[#22C55E] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Buka Lelang
                      </button>
                    )}
                    {auc.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAuctionApi({ action: "close", auctionId: auc.id })}
                        className="rounded-xl bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Tutup &amp; Tetapkan Pemenang
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {auc.items.map((ai) => {
                  const highest = ai.bids[0]?.amount ?? ai.startingPrice;
                  return (
                    <div
                      key={ai.id}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900">{ai.item.name}</p>
                          <p className="text-xs text-slate-500">
                            {ai.item.itemCode} · {ai.item.category}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase text-slate-500">
                            {ai.bids[0] ? "Bid Tertinggi" : "Harga Awal"}
                          </p>
                          <p className="text-sm font-bold text-[#075985]">
                            {formatIDR(highest)}
                          </p>
                        </div>
                      </div>

                      {auc.status === "OPEN" && (
                        <div className="flex gap-2">
                          <input
                            type="number"
                            placeholder="Nominal bid (Rp)"
                            value={bidAmounts[ai.id] ?? ""}
                            onChange={(e) =>
                              setBidAmounts((prev) => ({ ...prev, [ai.id]: e.target.value }))
                            }
                            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAuctionApi({
                                action: "bid",
                                auctionItemId: ai.id,
                                amount: Number(bidAmounts[ai.id]),
                              })
                            }
                            className="rounded-xl bg-gradient-to-r from-[#075985] to-[#0EA5A4] px-4 py-2 text-xs font-bold text-white"
                          >
                            Bid
                          </motion.button>
                        </div>
                      )}

                      {ai.settlement && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">
                              Menang: {formatIDR(ai.settlement.winningAmount)}
                            </span>
                            <StatusBadge status={ai.settlement.status} />
                          </div>
                          <p className="text-slate-500">
                            Bayar: {ai.settlement.paymentStatus} · Serah Terima:{" "}
                            {ai.settlement.deliveryStatus}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {canVerifyPay && ai.settlement.paymentStatus === "PENDING" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  callAuctionApi(
                                    {
                                      action: "verify-payment",
                                      settlementId: ai.settlement!.id,
                                      paymentAmount: Number(ai.settlement!.winningAmount),
                                      paymentMethod: "BANK_TRANSFER",
                                    },
                                    true
                                  )
                                }
                                className="rounded-lg bg-[#0EA5A4] px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Verifikasi Pembayaran
                              </button>
                            )}
                            {canDeliver &&
                              ai.settlement.paymentStatus === "PAID" &&
                              ai.settlement.deliveryStatus !== "RELEASED" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    callAuctionApi({
                                      action: "deliver",
                                      settlementId: ai.settlement!.id,
                                      condition: "GOOD",
                                    })
                                  }
                                  className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-white"
                                >
                                  Serahkan Barang &amp; Tutup
                                </button>
                              )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </AnimatedCard>
          ))}
        </div>
      )}
    </PageTransition>
  );
}
