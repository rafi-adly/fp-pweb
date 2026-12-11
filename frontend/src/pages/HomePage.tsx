import { useEffect, useState } from "react";
import { api } from "../lib/api";

type HealthResponse = {
  data: {
    ok: boolean;
    db?: string;
  };
};

export function HomePage() {
  const [ok, setOk] = useState<boolean | null>(null);
  const [dbStatus, setDbStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    api
      .get<HealthResponse>("/health", controller.signal)
      .then((res) => {
        setOk(res.data.ok);
        setDbStatus(res.data.db ?? null);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Gagal memeriksa status API");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    // Batalkan permintaan bila komponen dilepas sebelum respons tiba.
    return () => controller.abort();
  }, []);

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <span className="inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
          Kerangka Proyek Siap
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
          Selamat datang di NafisFood
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Kerangka dasar frontend (React, Vite, React Router, dan Tailwind CSS v4) serta backend
          (Express 5 dan TypeScript) telah aktif. Modul database, API bisnis, dan halaman operasional
          akan dibangun pada fase berikutnya.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Status Koneksi Backend
        </h2>
        <div className="mt-3">
          {loading && (
            <p className="text-sm text-slate-600">Memeriksa koneksi ke endpoint /api/health...</p>
          )}
          {!loading && error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              Backend tidak terjangkau: {error}
            </div>
          )}
          {!loading && !error && ok && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              API Terhubung — GET /api/health menjawab ok: true
              {dbStatus === "connected" ? " (Neon Postgres terhubung)" : ""}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
