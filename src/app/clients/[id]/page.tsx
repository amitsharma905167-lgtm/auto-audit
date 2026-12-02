'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';

type ClientStatus = 'New' | 'Audit Sent' | 'Follow-up' | 'Converted' | 'Lost';

interface ClientDetail {
  id: number;
  business_name: string;
  website_url: string;
  hostname: string;
  contact_person: string;
  phone: string;
  email: string;
  city: string;
  notes: string;
  status: ClientStatus;
}

interface AuditHistoryItem {
  id: number;
  url: string;
  status: string;
  overall_score: number | null;
  created_at: string;
  completed_at: string | null;
}

export default function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [audits, setAudits] = useState<AuditHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/clients/${params.id}`);
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = (await res.json()) as { client: ClientDetail; audits: AuditHistoryItem[] };
    setClient(data.client);
    setAudits(data.audits);
    setLoading(false);
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client) return;
    setSaving(true);
    await fetch(`/api/clients/${client.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(client),
    });
    setSaving(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  const handleRerun = async () => {
    if (!client) return;
    setRerunning(true);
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
    if (data.auditId) router.push(`/audits/${data.auditId}`);
  };

  const handleDelete = async () => {
    if (!client || !confirm('Delete this client and all saved audits?')) return;
    await fetch(`/api/clients/${client.id}`, { method: 'DELETE' });
    router.push('/');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading client…
      </div>
    );
  }
  if (!client) {
    return <div className="py-12 text-center text-sm text-slate-500">Client not found.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4 text-slate-600" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-[#072a5c]">{client.business_name}</h1>
            <p className="text-xs text-slate-500">{client.website_url}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void handleRerun()}
            disabled={rerunning}
            className="inline-flex items-center gap-2 rounded-lg bg-[#00a651] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
          >
            {rerunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Re-run Audit
          </button>
          <button
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Client CRM Form */}
        <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#072a5c]">Client Details</h2>
            {savedToast && <span className="text-xs font-semibold text-emerald-600">Saved!</span>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Business Name</label>
            <input
              value={client.business_name}
              onChange={(e) => setClient({ ...client, business_name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Website</label>
            <input
              value={client.website_url}
              onChange={(e) => setClient({ ...client, website_url: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Contact Person</label>
              <input
                value={client.contact_person}
                onChange={(e) => setClient({ ...client, contact_person: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">City</label>
              <input
                value={client.city}
                onChange={(e) => setClient({ ...client, city: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
              <input
                value={client.phone}
                onChange={(e) => setClient({ ...client, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
              <input
                value={client.email}
                onChange={(e) => setClient({ ...client, email: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">CRM Status</label>
            <select
              value={client.status}
              onChange={(e) => setClient({ ...client, status: e.target.value as ClientStatus })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              {(['New', 'Audit Sent', 'Follow-up', 'Converted', 'Lost'] as ClientStatus[]).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Notes</label>
            <textarea
              rows={4}
              value={client.notes}
              onChange={(e) => setClient({ ...client, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              placeholder="Call notes, follow-up reminders, retainer details…"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#072a5c] py-2.5 text-sm font-semibold text-white hover:bg-[#0c3b7e]"
          >
            <Save className="h-4 w-4" /> Save Changes
          </button>
        </form>

        {/* Audit History & Score Comparison */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <h2 className="text-base font-bold text-[#072a5c]">Audit History &amp; Score Comparison</h2>
          <p className="mt-1 text-xs text-slate-500">
            Re-run audits to track Lighthouse score improvements over time.
          </p>

          <div className="mt-4 space-y-3">
            {audits.map((a, idx) => {
              const prev = audits[idx + 1];
              const delta =
                typeof a.overall_score === 'number' && typeof prev?.overall_score === 'number'
                  ? a.overall_score - prev.overall_score
                  : null;
              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#072a5c]">Audit #{a.id}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          a.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : a.status === 'failed'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {a.status}
                      </span>
                      {typeof a.overall_score === 'number' && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                          {a.overall_score}/100
                        </span>
                      )}
                      {delta !== null && delta !== 0 && (
                        <span
                          className={`text-xs font-bold ${
                            delta > 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta} vs prev
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {new Date(a.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/audits/${a.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5" /> Preview / Edit
                    </Link>
                    {a.status === 'completed' && (
                      <a
                        href={`/api/audits/${a.id}/pdf`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#072a5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c3b7e]"
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
