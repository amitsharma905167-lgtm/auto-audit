'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Globe, Loader2, MapPin, Play, Building2 } from 'lucide-react';

export default function NewAuditPage() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [targetKeyword, setTargetKeyword] = useState('');
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!url.trim()) {
      setError('Please enter a valid website URL.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          businessName: businessName.trim(),
          targetKeyword: targetKeyword.trim(),
          city: city.trim(),
        }),
      });
      const data = (await res.json()) as { auditId?: number; error?: string };
      if (!res.ok || !data.auditId) {
        setError(data.error || 'Failed to launch audit');
        setSubmitting(false);
        return;
      }
      router.push(`/audits/${data.auditId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-[#072a5c]">Run New Website Audit</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Collects live PageSpeed Insights, CrUX field metrics, Playwright crawl, SSL/TLS, security headers, RDAP domain age, Safe Browsing, and optional GBP/SERP data.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              Website URL <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Globe className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm focus:border-[#072a5c] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                Business Name <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Acme Plumbing"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm focus:border-[#072a5c] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                City <span className="font-normal text-slate-400">(optional, for Google Places)</span>
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Austin, TX"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm focus:border-[#072a5c] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              Target Keyword <span className="font-normal text-slate-400">(optional — auto-detected from site if empty)</span>
            </label>
            <input
              type="text"
              value={targetKeyword}
              onChange={(e) => setTargetKeyword(e.target.value)}
              placeholder="e.g. emergency dentist austin or natural skincare india"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#072a5c] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{error}</div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00a651] py-3 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            <span>{submitting ? 'Starting Audit…' : 'Run Real-Data Audit'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
