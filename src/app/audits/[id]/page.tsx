'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Code2,
  Download,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ReportSlots, SLOT_LIMITS } from '@/lib/report/types';

interface AuditLog {
  step: string;
  status: 'ok' | 'skipped' | 'error';
  message: string;
  durationMs?: number;
}

interface AuditPayload {
  audit: {
    id: number;
    client_id: number;
    url: string;
    status: 'running' | 'completed' | 'failed';
    progress_message: string;
    progress_pct: number;
    overall_score: number | null;
    created_at: string;
    slots: ReportSlots | null;
    rawData: Record<string, unknown> | null;
    logs: AuditLog[];
  };
  client: {
    id: number;
    business_name: string;
    status: string;
  } | null;
}

function SlotInput({
  label,
  value,
  max,
  multiline,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  multiline?: boolean;
  onChange: (val: string) => void;
}) {
  const len = value.length;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-700">{label}</label>
        <span className={`text-[11px] font-mono ${len >= max ? 'text-amber-600' : 'text-slate-400'}`}>
          {len}/{max}
        </span>
      </div>
      {multiline ? (
        <textarea
          rows={2}
          maxLength={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#072a5c] focus:outline-none"
        />
      ) : (
        <input
          type="text"
          maxLength={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#072a5c] focus:outline-none"
        />
      )}
    </div>
  );
}

export default function AuditReportPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<AuditPayload | null>(null);
  const [slots, setSlots] = useState<ReportSlots | null>(null);
  const [tab, setTab] = useState<'preview' | 'edit' | 'raw'>('preview');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [iframeKey, setIframeKey] = useState(0);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [downloadedAndCleaned, setDownloadedAndCleaned] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(940);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setPreviewWidth(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [data?.audit.status, tab]);

  const fetchAudit = useCallback(async () => {
    const res = await fetch(`/api/audits/${params.id}`);
    if (!res.ok) return null;
    const json = (await res.json()) as AuditPayload;
    setData(json);
    if (json.audit.slots && !slots) {
      setSlots(json.audit.slots);
    }
    return json;
  }, [params.id, slots]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      const res = await fetch(`/api/audits/${params.id}`);
      if (!active || !res.ok) return;
      const json = (await res.json()) as AuditPayload;
      setData(json);
      if (json.audit.slots) {
        setSlots((prev) => prev || json.audit.slots);
      }
      if (json.audit.status === 'running') {
        timer = setTimeout(() => void poll(), 900);
      }
    };

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [params.id]);

  const handleSaveEdits = async () => {
    if (!slots) return;
    setSaving(true);
    setSavedMsg('');
    const res = await fetch(`/api/audits/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slots }),
    });
    if (res.ok) {
      const updated = (await res.json()) as { slots: ReportSlots };
      setSlots(updated.slots);
      setIframeKey((k) => k + 1);
      setSavedMsg('Saved & refreshed!');
      setTimeout(() => setSavedMsg(''), 2500);
    }
    setSaving(false);
  };

  const handleClientStatus = async (status: string) => {
    if (!data?.client) return;
    await fetch(`/api/clients/${data.client.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    void fetchAudit();
  };

  const handleDownloadPdf = async () => {
    if (!data?.audit || downloadingPdf) return;
    setDownloadingPdf(true);
    setDownloadError('');
    try {
      const res = await fetch(`/api/audits/${data.audit.id}/pdf?cleanup=1`);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(errText || `PDF export failed (${res.status})`);
      }
      const disp = res.headers.get('Content-Disposition') || '';
      const match = disp.match(/filename="?([^"]+)"?/i);
      const fallbackDomain = (slots?.client_domain || 'website').replace(/[^a-zA-Z0-9.-]+/g, '_');
      const filename = match?.[1] || `Audit_${fallbackDomain}.pdf`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setDownloadedAndCleaned(true);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading audit…
      </div>
    );
  }

  const { audit, client } = data;

  if (audit.status === 'running') {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#00a651]" />
        <h1 className="mt-4 text-xl font-bold text-[#072a5c]">Running Live Website Audit</h1>
        <p className="mt-1 text-sm text-slate-500">{audit.url}</p>

        <div className="mt-6 h-3 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-[#00a651] transition-all duration-500"
            style={{ width: `${Math.max(8, audit.progress_pct)}%` }}
          />
        </div>
        <p className="mt-3 text-sm font-medium text-slate-700">{audit.progress_message}</p>
        <p className="mt-1 text-xs text-slate-400">
          Crawling live pages, Serper SEO &amp; Maps, SSL, security headers &amp; AI insights…
        </p>
      </div>
    );
  }

  if (audit.status === 'failed') {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center">
        <XCircle className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-3 text-lg font-bold text-slate-900">Audit Failed</h1>
        <p className="mt-1 text-sm text-rose-600">{audit.progress_message}</p>
        <Link href="/" className="mt-5 inline-block rounded-lg bg-[#072a5c] px-4 py-2 text-sm font-semibold text-white">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const previewScale = Math.min(1, Math.max(0.28, (previewWidth - 8) / 932));

  return (
    <div className="space-y-4">
      {downloadedAndCleaned && (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-emerald-900">
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <div className="font-semibold">PDF downloaded &amp; cleared from server</div>
              <div className="text-xs text-emerald-700">
                Temporary audit files were automatically deleted so server memory stays free.
              </div>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#072a5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0c3b7e]"
          >
            <Plus className="h-3.5 w-3.5" /> New Website Audit
          </Link>
        </div>
      )}

      {downloadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {downloadError}
        </div>
      )}

      {/* Top Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <Link
            href={client ? `/clients/${client.id}` : '/'}
            className="mt-0.5 shrink-0 rounded-lg border border-slate-200 p-2 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4 text-slate-600" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-bold text-[#072a5c] sm:text-lg">
                {client?.business_name || slots?.client_name}
              </h1>
              <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-[#072a5c]">
                Score: {audit.overall_score ?? 'N/A'}/100
              </span>
            </div>
            <p className="break-all text-xs text-slate-500">{audit.url}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {client && (
            <select
              value={client.status}
              onChange={(e) => void handleClientStatus(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 sm:w-auto"
            >
              {['New', 'Audit Sent', 'Follow-up', 'Converted', 'Lost'].map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-3 rounded-lg border border-slate-200 p-0.5 sm:flex">
            <button
              onClick={() => setTab('preview')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                tab === 'preview' ? 'bg-[#072a5c] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </button>
            <button
              onClick={() => setTab('edit')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                tab === 'edit' ? 'bg-[#072a5c] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              onClick={() => setTab('raw')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                tab === 'raw' ? 'bg-[#072a5c] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" /> Data
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={downloadingPdf || downloadedAndCleaned}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#00a651] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60 sm:w-auto sm:py-2"
          >
            {downloadingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>
              {downloadingPdf
                ? 'Creating PDF…'
                : downloadedAndCleaned
                  ? 'Downloaded & Cleared'
                  : 'Download PDF'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {tab === 'raw' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-bold text-[#072a5c]">Data Source Execution Logs</h2>
            <div className="mt-3 space-y-2.5">
              {audit.logs.map((l, idx) => (
                <div key={idx} className="flex items-start gap-2.5 rounded-lg border border-slate-100 p-2.5 text-xs">
                  {l.status === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : l.status === 'skipped' ? (
                    <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-amber-100 text-center text-[10px] font-bold leading-4 text-amber-700">
                      !
                    </span>
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  )}
                  <div>
                    <div className="font-semibold uppercase text-slate-700">
                      {l.step} {l.durationMs ? `(${l.durationMs}ms)` : ''}
                    </div>
                    <div className="text-slate-500">{l.message}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-bold text-[#072a5c]">Stored Raw JSON (Source Traceability)</h2>
            <pre className="mt-3 max-h-[650px] overflow-auto rounded-lg bg-slate-900 p-4 text-[11px] text-emerald-300">
              {JSON.stringify(audit.rawData, null, 2)}
            </pre>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Edit Panel */}
          {tab === 'edit' && slots && (
            <div className="max-h-[82vh] space-y-4 overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
              <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-2 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
                <span className="text-sm font-bold text-[#072a5c]">Edit Report Text</span>
                <div className="flex items-center gap-2">
                  {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
                  <button
                    onClick={() => void handleSaveEdits()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#072a5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c3b7e]"
                  >
                    <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save & Refresh'}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Strict character limits are enforced so text never overflows or breaks the locked PDF design.
              </p>

              <div className="space-y-3 border-b border-slate-100 pb-4">
                <div className="text-xs font-bold uppercase text-emerald-700">Page 1 — Cover</div>
                <SlotInput
                  label="Client Name"
                  value={slots.client_name}
                  max={SLOT_LIMITS.client_name}
                  onChange={(v) => setSlots({ ...slots, client_name: v })}
                />
                <SlotInput
                  label="Lead Sentence Ending"
                  value={slots.p1_lead_post}
                  max={82}
                  onChange={(v) => setSlots({ ...slots, p1_lead_post: v })}
                />
                <SlotInput
                  label="Search Query"
                  value={slots.p1_search_query}
                  max={SLOT_LIMITS.p1_search_query}
                  onChange={(v) => setSlots({ ...slots, p1_search_query: v })}
                />
                <SlotInput
                  label="Client SERP Status"
                  value={slots.p1_client_status}
                  max={SLOT_LIMITS.p1_client_status}
                  onChange={(v) => setSlots({ ...slots, p1_client_status: v })}
                />
                <SlotInput
                  label="Floating Card 1 Title"
                  value={slots.p1_float_1_title}
                  max={SLOT_LIMITS.p1_float_1_title}
                  onChange={(v) => setSlots({ ...slots, p1_float_1_title: v })}
                />
                <SlotInput
                  label="Floating Card 1 Body"
                  value={slots.p1_float_1_body}
                  max={SLOT_LIMITS.p1_float_1_body}
                  onChange={(v) => setSlots({ ...slots, p1_float_1_body: v })}
                />
              </div>

              <div className="space-y-3 border-b border-slate-100 pb-4">
                <div className="text-xs font-bold uppercase text-emerald-700">Page 3 — Signals &amp; Google Preview</div>
                {(['sig1', 'sig2', 'sig3'] as const).map((k, i) => (
                  <div key={k} className="space-y-2 rounded-lg bg-slate-50 p-2.5">
                    <SlotInput
                      label={`Signal ${i + 1} Title`}
                      value={slots[k].title}
                      max={SLOT_LIMITS.sig_title}
                      onChange={(v) => setSlots({ ...slots, [k]: { ...slots[k], title: v } })}
                    />
                    <SlotInput
                      label={`Signal ${i + 1} Description`}
                      value={slots[k].desc}
                      max={SLOT_LIMITS.sig_desc}
                      multiline
                      onChange={(v) => setSlots({ ...slots, [k]: { ...slots[k], desc: v } })}
                    />
                  </div>
                ))}
                <SlotInput
                  label="After Fix Title"
                  value={slots.p3_after_title}
                  max={SLOT_LIMITS.p3_after_title}
                  onChange={(v) => setSlots({ ...slots, p3_after_title: v })}
                />
                <SlotInput
                  label="After Fix Description"
                  value={slots.p3_after_desc}
                  max={SLOT_LIMITS.p3_after_desc}
                  onChange={(v) => setSlots({ ...slots, p3_after_desc: v })}
                />
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold uppercase text-emerald-700">Page 4 — 6 Issue &amp; Fix Cards</div>
                {(['issue1', 'issue2', 'issue3', 'issue4', 'issue5', 'issue6'] as const).map((k, i) => (
                  <div key={k} className="space-y-2 rounded-lg bg-slate-50 p-2.5">
                    <SlotInput
                      label={`Issue #${i + 1} Title`}
                      value={slots[k].title}
                      max={SLOT_LIMITS.issue_title}
                      onChange={(v) => setSlots({ ...slots, [k]: { ...slots[k], title: v } })}
                    />
                    <SlotInput
                      label={`Issue #${i + 1} TODAY`}
                      value={slots[k].today}
                      max={SLOT_LIMITS.issue_today}
                      onChange={(v) => setSlots({ ...slots, [k]: { ...slots[k], today: v } })}
                    />
                    <SlotInput
                      label={`Issue #${i + 1} FIX`}
                      value={slots[k].fix}
                      max={SLOT_LIMITS.issue_fix}
                      onChange={(v) => setSlots({ ...slots, [k]: { ...slots[k], fix: v } })}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Responsive Report Preview (scales cleanly on mobile & desktop) */}
          <div
            ref={previewContainerRef}
            className={`${tab === 'edit' ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 bg-slate-100 p-2 sm:p-4`}
          >
            {downloadedAndCleaned ? (
              <div className="flex flex-col items-center justify-center rounded-lg bg-white px-4 py-16 text-center">
                <CheckCircle2 className="h-10 w-10 text-[#00a651]" />
                <p className="mt-3 text-sm font-bold text-[#072a5c]">
                  Report PDF downloaded &amp; removed from server
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Run a fresh audit anytime to generate a new report.
                </p>
              </div>
            ) : (
              <div
                className="mx-auto overflow-hidden rounded-lg bg-white shadow"
                style={{
                  width: `${Math.round(932 * previewScale)}px`,
                  height: `${Math.round(6600 * previewScale)}px`,
                }}
              >
                <iframe
                  key={iframeKey}
                  src={`/api/audits/${audit.id}/html?v=${iframeKey}`}
                  title="Audit Report Preview"
                  scrolling="no"
                  className="block border-0 bg-white"
                  style={{
                    width: '932px',
                    height: '6600px',
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
