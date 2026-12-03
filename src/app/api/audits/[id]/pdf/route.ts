import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { generateGroundedCopy } from '@/lib/audit/gemini';
import { mapAuditToReportSlots } from '@/lib/audit/mapper';
import { RawAuditData } from '@/lib/audit/types';
import { deleteAuditAndCleanup, getAgencySettings, getAuditById } from '@/lib/db';
import { generateReportPdfBuffer } from '@/lib/report/pdf';
import { ReportSlots } from '@/lib/report/types';

function getTempPdfPath(auditId: number): string {
  return path.join(os.tmpdir(), `vgds-ready-${auditId}.pdf`);
}

function getSafeFilename(slots: ReportSlots, completedAt?: string | null, createdAt?: string): string {
  const safeDomain = (slots.client_domain || 'website')
    .replace(/[^a-zA-Z0-9.-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const yyyyMm = (completedAt || createdAt || new Date().toISOString()).slice(0, 7);
  return `Audit_${safeDomain || 'website'}_${yyyyMm}.pdf`;
}

async function buildAuditPdf(auditId: number): Promise<{ buffer: Buffer; filename: string } | null> {
  const audit = getAuditById(auditId);
  if (!audit || !audit.slots_json) return null;

  const slots = JSON.parse(audit.slots_json) as ReportSlots;
  const filename = getSafeFilename(slots, audit.completed_at, audit.created_at);
  const rawData = audit.raw_data_json ? (JSON.parse(audit.raw_data_json) as RawAuditData) : null;
  const agency = getAgencySettings();

  const buffer = await generateReportPdfBuffer(slots, agency, {
    onOverflowRetry: rawData
      ? async (overflows) => {
          const corrections = overflows.map(
            (o) =>
              `Slot "${o.slot}" overflowed container (${o.scrollHeight}x${o.scrollWidth} > ${o.clientHeight}x${o.clientWidth}); make it shorter.`
          );
          const leaks = rawData.checks.filter((c) => !c.pass);
          const shorterCopy = await generateGroundedCopy(rawData, leaks, corrections);
          return mapAuditToReportSlots(rawData, shorterCopy);
        }
      : undefined,
  });

  return { buffer, filename };
}

/**
 * Step 1 for mobile/browser downloads: prepares the PDF buffer into a short-lived temp file
 * so the subsequent top-level GET download responds in <20ms and goes straight into Phone My Files / Downloads.
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auditId = Number(id);
  const built = await buildAuditPdf(auditId);
  if (!built) {
    return NextResponse.json({ error: 'Audit report not ready' }, { status: 404 });
  }
  const tmpPath = getTempPdfPath(auditId);
  fs.writeFileSync(tmpPath, built.buffer);
  // Safety expiry if client disconnects before GET
  setTimeout(() => {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }, 60000);

  return NextResponse.json({
    ok: true,
    filename: built.filename,
    downloadUrl: `/api/audits/${auditId}/pdf?cleanup=1`,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auditId = Number(id);
  const audit = getAuditById(auditId);
  if (!audit || !audit.slots_json) {
    return NextResponse.json({ error: 'Audit report not ready' }, { status: 404 });
  }
  const slots = JSON.parse(audit.slots_json) as ReportSlots;
  const filename = getSafeFilename(slots, audit.completed_at, audit.created_at);

  const tmpPath = getTempPdfPath(auditId);
  let pdfBuffer: Buffer;
  if (fs.existsSync(tmpPath)) {
    pdfBuffer = fs.readFileSync(tmpPath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  } else {
    const built = await buildAuditPdf(auditId);
    if (!built) {
      return NextResponse.json({ error: 'Audit report not ready' }, { status: 404 });
    }
    pdfBuffer = built.buffer;
  }

  // Auto-delete heavy audit record & any temp files shortly after HTTP stream completes
  if (req.nextUrl.searchParams.get('cleanup') === '1') {
    setTimeout(() => {
      deleteAuditAndCleanup(auditId);
    }, 3500);
  }

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Content-Length': String(pdfBuffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
