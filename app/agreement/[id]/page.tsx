"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Printer, ArrowLeft } from "lucide-react";
import { formatIDR, formatDate, formatDateTime } from "@/app/lib/format";

interface PrintableData {
  agreement: {
    id: string;
    agreementNumber: string;
    contractVersion: string;
    status: string;
    qardhAmount: string;
    ujrahAmount: string;
    administrativeFee: string;
    totalRepaymentAmount: string;
    startDate: string;
    maturityDate: string;
    renderedContentHash: string | null;
    signatures: Array<{
      id: string;
      partyType: string;
      signerName: string;
      signedAt: string | null;
    }>;
  };
  renderedContent: string;
}

export default function PrintableAgreementPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<PrintableData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!params?.id) return;
    fetch(`/api/v1/agreement?agreementId=${params.id}&print=true`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [params?.id]);

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Memuat dokumen akad...</div>;
  }

  if (!data?.agreement) {
    return (
      <div className="p-8 text-center text-sm text-slate-600">
        Dokumen akad tidak ditemukan atau Anda tidak memiliki akses.
      </div>
    );
  }

  const { agreement, renderedContent } = data;

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-8 px-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center justify-between no-print">
          <Link
            href="/dashboard/agreement"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#075985] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Daftar Akad
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#075985] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0C4A6E]"
          >
            <Printer className="h-4 w-4" />
            Cetak Dokumen Akad
          </button>
        </div>

        <article className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              <h1 className="text-xl font-bold text-[#075985]">
                AKAD QARDH WAL RAHN (NON-RIBA)
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Nomor: {agreement.agreementNumber} · Template Versi {agreement.contractVersion}
              </p>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
              {agreement.status}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-[#F8FAFC] border border-slate-200 p-4 text-xs">
            <div>
              <p className="text-slate-500">Pokok Qardh</p>
              <p className="font-bold text-slate-900 mt-0.5">{formatIDR(agreement.qardhAmount)}</p>
            </div>
            <div>
              <p className="text-slate-500">Ujrah (Snapshot)</p>
              <p className="font-bold text-slate-900 mt-0.5">{formatIDR(agreement.ujrahAmount)}</p>
            </div>
            <div>
              <p className="text-slate-500">Administrasi</p>
              <p className="font-bold text-slate-900 mt-0.5">
                {formatIDR(agreement.administrativeFee)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Total Kewajiban</p>
              <p className="font-bold text-[#075985] mt-0.5">
                {formatIDR(agreement.totalRepaymentAmount)}
              </p>
            </div>
          </div>

          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
            {renderedContent}
          </pre>

          <div className="grid grid-cols-2 gap-6 border-t border-slate-200 pt-6 text-xs">
            {["COMPANY", "CUSTOMER"].map((party) => {
              const sig = agreement.signatures.find((s) => s.partyType === party);
              return (
                <div key={party} className="rounded-lg border border-slate-200 p-4 text-center">
                  <p className="font-semibold text-slate-700">
                    {party === "COMPANY" ? "PIHAK PERTAMA (PERUSAHAAN)" : "PIHAK KEDUA (NASABAH)"}
                  </p>
                  <div className="my-5">
                    {sig ? (
                      <p className="font-bold text-emerald-700">
                        ✓ Ditandatangani Elektronik
                      </p>
                    ) : (
                      <p className="text-slate-400 italic">Belum ditandatangani</p>
                    )}
                  </div>
                  <p className="font-semibold text-slate-900">{sig?.signerName ?? "...................."}</p>
                  {sig?.signedAt && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {formatDateTime(sig.signedAt)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-400 flex flex-wrap justify-between gap-2">
            <span>
              Masa Akad: {formatDate(agreement.startDate)} s.d. {formatDate(agreement.maturityDate)}
            </span>
            {agreement.renderedContentHash && (
              <span className="font-mono">
                SHA-256: {agreement.renderedContentHash.slice(0, 24)}...
              </span>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
