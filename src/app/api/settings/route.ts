import { NextRequest, NextResponse } from 'next/server';
import { getAgencySettings, saveAgencySettings } from '@/lib/db';
import { AgencySettingsData } from '@/lib/report/types';

export async function GET() {
  return NextResponse.json({ settings: getAgencySettings() });
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as { settings?: AgencySettingsData };
    if (!body.settings) {
      return NextResponse.json({ error: 'settings payload required' }, { status: 400 });
    }
    const saved = saveAgencySettings(body.settings);
    return NextResponse.json({ settings: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save settings' },
      { status: 400 }
    );
  }
}
