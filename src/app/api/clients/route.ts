import { NextRequest, NextResponse } from 'next/server';
import { findOrCreateClient, listClients } from '@/lib/db';
import { normalizeUrl } from '@/lib/audit/runner';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') || undefined;
  const status = searchParams.get('status') || undefined;
  const minScoreRaw = searchParams.get('minScore');
  const maxScoreRaw = searchParams.get('maxScore');

  const clients = listClients({
    q,
    status,
    minScore: minScoreRaw ? Number(minScoreRaw) : undefined,
    maxScore: maxScoreRaw ? Number(maxScoreRaw) : undefined,
  });
  return NextResponse.json({ clients });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      url?: string;
      businessName?: string;
      city?: string;
    };
    if (!body.url?.trim()) {
      return NextResponse.json({ error: 'Website URL is required' }, { status: 400 });
    }
    const { url, hostname } = normalizeUrl(body.url);
    const client = findOrCreateClient({
      websiteUrl: url,
      hostname,
      businessName: body.businessName,
      city: body.city,
    });
    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid request' },
      { status: 400 }
    );
  }
}
