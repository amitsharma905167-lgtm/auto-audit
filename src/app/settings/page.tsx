'use client';

import { useEffect, useState } from 'react';
import { Loader2, Save, Upload } from 'lucide-react';
import { AgencySettingsData } from '@/lib/report/types';

export default function SettingsPage() {
  const [settings, setSettings] = useState<AgencySettingsData | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((d: { settings: AgencySettingsData }) => setSettings(d.settings));
  }, []);

  const handleFileUpload = (file: File, onDataUrl: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    });
    setSaving(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  if (!settings) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading settings…
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h1 className="text-xl font-bold text-[#072a5c]">Agency Branding Settings</h1>
          <p className="mt-1 text-xs text-slate-500">
            Updates header/footer branding across Pages 1–5 and Page 5 team/contact slots without altering the locked PDF layout.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {savedToast && <span className="text-xs font-semibold text-emerald-600">Saved!</span>}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#00a651] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Header, Footer &amp; Contact</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Agency Name (max 36)</label>
            <input
              maxLength={36}
              value={settings.agency_name}
              onChange={(e) => setSettings({ ...settings, agency_name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Tagline (max 44)</label>
            <input
              maxLength={44}
              value={settings.agency_tagline}
              onChange={(e) => setSettings({ ...settings, agency_tagline: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Email (max 32)</label>
            <input
              maxLength={32}
              value={settings.agency_email}
              onChange={(e) => setSettings({ ...settings, agency_email: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Phone (max 22)</label>
            <input
              maxLength={22}
              value={settings.agency_phone}
              onChange={(e) => setSettings({ ...settings, agency_phone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Website (max 32)</label>
            <input
              maxLength={32}
              value={settings.agency_website}
              onChange={(e) => setSettings({ ...settings, agency_website: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Agency Logo</label>
            <div className="flex items-center gap-3">
              <img src={settings.agency_logo_url} alt="Logo" className="h-10 w-10 rounded border border-slate-200 object-contain p-1" />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" /> Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, (url) => setSettings({ ...settings, agency_logo_url: url }));
                  }}
                />
              </label>
            </div>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Page 5 Team Subtitle (max 92)</label>
          <input
            maxLength={92}
            value={settings.p5_team_subtitle}
            onChange={(e) => setSettings({ ...settings, p5_team_subtitle: e.target.value })}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {settings.team.map((member, idx) => (
          <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <img src={member.photoUrl} alt={member.name} className="h-12 w-12 rounded-lg object-cover" />
              <label className="cursor-pointer text-xs font-semibold text-[#072a5c] hover:underline">
                Change photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      handleFileUpload(f, (url) => {
                        const next = [...settings.team] as AgencySettingsData['team'];
                        next[idx] = { ...member, photoUrl: url };
                        setSettings({ ...settings, team: next });
                      });
                    }
                  }}
                />
              </label>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Role Label</label>
              <input
                maxLength={28}
                value={member.role}
                onChange={(e) => {
                  const next = [...settings.team] as AgencySettingsData['team'];
                  next[idx] = { ...member, role: e.target.value };
                  setSettings({ ...settings, team: next });
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Name</label>
              <input
                maxLength={24}
                value={member.name}
                onChange={(e) => {
                  const next = [...settings.team] as AgencySettingsData['team'];
                  next[idx] = { ...member, name: e.target.value };
                  setSettings({ ...settings, team: next });
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Bio (max 86)</label>
              <textarea
                rows={3}
                maxLength={86}
                value={member.bio}
                onChange={(e) => {
                  const next = [...settings.team] as AgencySettingsData['team'];
                  next[idx] = { ...member, bio: e.target.value };
                  setSettings({ ...settings, team: next });
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        ))}
      </div>
    </form>
  );
}
