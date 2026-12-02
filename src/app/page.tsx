'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  FileText,
  Filter,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';

type ClientStatus = 'New' | 'Audit Sent' | 'Follow-up' | 'Converted' | 'Lost';

interface ClientItem {
  id: number;
  business_name: string;
  website_url: string;
  hostname: string;
  contact_person: string;
  phone: string;
  email: string;
  city: string;
  status: ClientStatus;
  created_at: string;
  updated_at: string;
  latest_score: number | null;
  latest_audit_id: number | null;
  latest_audit_date: string | null;
  audit_count: number;
}

const STATUSES: Array<'All' | ClientStatus> = [
  'All',
  'New',
  'Audit Sent',
  'Follow-up',
  'Converted',
  'Lost',
];

const STATUS_BADGE: Record<ClientStatus, string> = {
  New: 'bg-slate-100 text-slate-700',
  'Audit Sent': 'bg-blue-50 text-blue-700',
  'Follow-up': 'bg-amber-50 text-amber-700',
  Converted: 'bg-emerald-50 text-emerald-700',
  Lost: 'bg-rose-50 text-rose-700',
};

export default function DashboardPage() {
  const router = useRouter();
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [scoreFilter, setScoreFilter] = useState<'all' | 'low' | 'good'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'score-asc' | 'score-desc'>('recent');
  const [rerunningId, setRerunningId] = useState<number | null>(null);

  const [quickUrl, setQuickUrl] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickKeyword, setQuickKeyword] = useState('');
  const [quickCity, setQuickCity] = useState('');
  const [startingQuick, setStartingQuick] = useState(false);
  const [quickError, setQuickError] = useState('');

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (scoreFilter === 'low') params.set('maxScore', '69');
      if (scoreFilter === 'good') params.set('minScore', '70');
      const res = await fetch(`/api/clients?${params.toString()}`);
      const data = (await res.json()) as { clients: ClientItem[] };
      setClients(data.clients || []);
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, scoreFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadClients();
    }, 180);
    return () => clearTimeout(t);
  }, [loadClients]);

  const handleStatusChange = async (clientId: number, status: ClientStatus) => {
    setClients((prev) => prev.map((c) => (c.id === clientId ? { ...c, status } : c)));
    await fetch(`/api/clients/${clientId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  };

  const handleQuickAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError('');
    if (!quickUrl.trim()) {
      setQuickError('Please paste a website URL');
      return;
    }
    setStartingQuick(true);
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: quickUrl.trim(),
          businessName: quickName.trim(),
          targetKeyword: quickKeyword.trim(),
          city: quickCity.trim(),
        }),
      });
      const data = (await res.json()) as { auditId?: number; error?: string };
      if (!res.ok || !data.auditId) {
        setQuickError(data.error || 'Could not start audit');
        setStartingQuick(false);
        return;
      }
      router.push(`/audits/${data.auditId}`);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Network error');
      setStartingQuick(false);
    }
  };

  const handleRerun = async (client: ClientItem) => {
    setRerunningId(client.id);
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: client.website_url,
          businessName: client.business_name,
          city: client.city,
        }),
      });
      const data = (await res.json()) as { auditId?: number };
      if (data.auditId) {
        router.push(`/audits/${data.auditId}`);
      }
    } finally {
      setRerunningId(null);
    }
  };

  const sorted = [...clients].sort((a, b) => {
    if (sortBy === 'score-asc') return (a.latest_score ?? 999) - (b.latest_score ?? 999);
    if (sortBy === 'score-desc') return (b.latest_score ?? -1) - (a.latest_score ?? -1);
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });

  const scored = clients.filter((c) => typeof c.latest_score === 'number');
  const avgScore = scored.length
    ? Math.round(scored.reduce((sum, c) => sum + (c.latest_score || 0), 0) / scored.length)
    : null;
  const convertedCount = clients.filter((c) => c.status === 'Converted').length;

  return (
    <div className="space-y-6">
      {/* Top Quick Audit Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-3.5">
            <img
              src="/report-assets/agency-logo.png"
              alt="Victor Growth Digital Services"
              className="h-11 w-11 rounded-xl border border-slate-100 bg-slate-50 p-1.5 object-contain"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#072a5c]">
                Victor Growth Digital Services — Instant Website Audit
              </h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Paste any website URL to generate a real-data 5-page audit report in ~20 seconds.
              </p>
            </div>
          </div>
          <Link
            href="/audit/new"
            className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#072a5c] hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" /> Full Form
          </Link>
        </div>

        <form onSubmit={handleQuickAudit} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="Paste website URL (e.g. https://example.com)"
            className="md:col-span-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#072a5c] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Business name (optional)"
            className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#072a5c] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={quickKeyword}
            onChange={(e) => setQuickKeyword(e.target.value)}
            placeholder="Target keyword (optional)"
            className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#072a5c] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={quickCity}
            onChange={(e) => setQuickCity(e.target.value)}
            placeholder="City (optional)"
            className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#072a5c] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={startingQuick}
            className="md:col-span-2 flex items-center justify-center gap-2 rounded-xl bg-[#00a651] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:opacity-60"
          >
            {startingQuick ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            <span>Run Audit</span>
          </button>
        </form>
        {quickError && <p className="mt-2 text-xs text-rose-600">{quickError}</p>}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Clients</div>
          <div className="mt-1 text-2xl font-bold text-[#072a5c]">{clients.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Audits Run</div>
          <div className="mt-1 text-2xl font-bold text-[#072a5c]">
            {clients.reduce((s, c) => s + (c.audit_count || 0), 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Avg. Lighthouse Score</div>
          <div className="mt-1 text-2xl font-bold text-[#072a5c]">
            {avgScore !== null ? `${avgScore}/100` : 'N/A'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Converted Clients</div>
          <div className="mt-1 text-2xl font-bold text-[#00a651]">{convertedCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search business, domain, city, or contact…"
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-[#072a5c] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | ClientStatus)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                Status: {st}
              </option>
            ))}
          </select>
          <select
            value={scoreFilter}
            onChange={(e) => setScoreFilter(e.target.value as 'all' | 'low' | 'good')}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="all">Score: All</option>
            <option value="low">Needs Fix (&lt; 70)</option>
            <option value="good">Healthy (≥ 70)</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'score-asc' | 'score-desc')}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="recent">Sort: Most Recent</option>
            <option value="score-asc">Sort: Lowest Score First</option>
            <option value="score-desc">Sort: Highest Score First</option>
          </select>
        </div>
      </div>

      {/* Client Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading clients…
          </div>
        ) : sorted.length === 0 ? (
          <div className="py-14 text-center">
            <Building2 className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">No audits yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Paste a website URL above and click Run Audit to create your first client report.
            </p>
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Client / Website</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Audit</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link href={`/clients/${c.id}`} className="font-semibold text-[#072a5c] hover:underline">
                        {c.business_name}
                      </Link>
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <span>{c.hostname}</span>
                        <a href={c.website_url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-slate-600">
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.city || '—'}</td>
                    <td className="px-4 py-3">
                      {typeof c.latest_score === 'number' ? (
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            c.latest_score >= 70
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {c.latest_score}/100
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">N/A</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={c.status}
                        onChange={(e) => void handleStatusChange(c.id, e.target.value as ClientStatus)}
                        className={`rounded-full border-0 px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[c.status]}`}
                      >
                        {STATUSES.filter((s) => s !== 'All').map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {c.latest_audit_date ? new Date(c.latest_audit_date).toLocaleDateString() : '—'}
                      <div className="text-[11px] text-slate-400">{c.audit_count || 0} audit(s)</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {c.latest_audit_id && (
                          <Link
                            href={`/audits/${c.latest_audit_id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <FileText className="h-3.5 w-3.5" /> Report
                          </Link>
                        )}
                        <button
                          onClick={() => void handleRerun(c)}
                          disabled={rerunningId === c.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#072a5c] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0b397a] disabled:opacity-60"
                        >
                          {rerunningId === c.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          Re-run
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="divide-y divide-slate-100 md:hidden">
            {sorted.map((c) => (
              <div key={c.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/clients/${c.id}`} className="block truncate font-semibold text-[#072a5c]">
                      {c.business_name}
                    </Link>
                    <div className="truncate text-xs text-slate-500">
                      {c.hostname} {c.city ? `· ${c.city}` : ''}
                    </div>
                  </div>
                  {typeof c.latest_score === 'number' ? (
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        c.latest_score >= 70 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {c.latest_score}/100
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">N/A</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={c.status}
                    onChange={(e) => void handleStatusChange(c.id, e.target.value as ClientStatus)}
                    className={`rounded-full border-0 px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[c.status]}`}
                  >
                    {STATUSES.filter((s) => s !== 'All').map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    {c.latest_audit_id && (
                      <Link
                        href={`/audits/${c.latest_audit_id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                      >
                        <FileText className="h-3.5 w-3.5" /> View
                      </Link>
                    )}
                    <button
                      onClick={() => void handleRerun(c)}
                      disabled={rerunningId === c.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#072a5c] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                    >
                      {rerunningId === c.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Re-run
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          </>
        )}
      </div>
    </div>
  );
}
