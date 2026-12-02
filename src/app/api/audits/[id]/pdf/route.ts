import { NextRequest, NextResponse } from 'next/server';
import { generateGroundedCopy } from '@/lib/audit/gemini';
import { mapAuditToReportSlots } from '@/lib/audit/mapper';
import { RawAuditData } from '@/lib/audit/types';
import { deleteAuditAndCleanup, getAgencySettings, getAuditById } from '@/lib/db';
import { generateReportPdfBuffer } from '@/lib/report/pdf';
import { ReportSlots } from '@/lib/report/types';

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
  const safeDomain = (slots.client_domain || 'website')
    .replace(/[^a-zA-Z0-9.-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const yyyyMm = (audit.completed_at || audit.created_at || new Date().toISOString()).slice(0, 7);
  const filename = `Audit_${safeDomain || 'website'}_${yyyyMm}.pdf`;

  const rawData = audit.raw_data_json ? (JSON.parse(audit.raw_data_json) as RawAuditData) : null;
  const agency = getAgencySettings();

  const pdfBuffer = await generateReportPdfBuffer(slots, agency, {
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

  // Auto-delete heavy audit record & any temp files right after streaming if requested
  if (req.nextUrl.searchParams.get('cleanup') === '1') {
    setTimeout(() => {
      deleteAuditAndCleanup(auditId);
    }, 3000);
  }

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(pdfBuffer.length),
      'Cache-Control': 'no-store',
    },
  });
}
