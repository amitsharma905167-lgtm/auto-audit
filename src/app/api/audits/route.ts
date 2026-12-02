import { NextRequest, NextResponse } from 'next/server';
import {
  cleanupStaleAudits,
  completeAuditRecord,
  createAuditRecord,
  failAuditRecord,
  findOrCreateClient,
  updateAuditProgress,
} from '@/lib/db';
import { normalizeUrl, runFullAudit } from '@/lib/audit/runner';

export async function POST(req: NextRequest) {
  try {
    cleanupStaleAudits(20);
    const body = (await req.json()) as {
      url?: string;
      businessName?: string;
      targetKeyword?: string;
      city?: string;
      clientId?: number;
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

    const audit = createAuditRecord(client.id, url);

    // Run audit asynchronously with a strict 90s safety timeout so it never hangs
    void (async () => {
      const safetyTimer = setTimeout(() => {
        failAuditRecord(audit.id, 'Audit timed out after 90 seconds. Please retry.');
      }, 90000);
      try {
        const result = await runFullAudit({
          url,
          businessName: body.businessName || client.business_name,
          targetKeyword: body.targetKeyword || '',
          city: body.city || client.city,
          onProgress: (msg, pct) => {
            updateAuditProgress(audit.id, msg, pct);
          },
        });
        clearTimeout(safetyTimer);
        completeAuditRecord(audit.id, client.id, result.rawData.overallScore, result.rawData, result.slots);
      } catch (err) {
        clearTimeout(safetyTimer);
        failAuditRecord(
          audit.id,
          err instanceof Error ? err.message : 'Unexpected audit failure'
        );
      }
    })();

    return NextResponse.json({ auditId: audit.id, clientId: client.id }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid URL or request' },
      { status: 400 }
    );
  }
}
