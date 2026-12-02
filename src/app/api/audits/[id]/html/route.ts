import { NextRequest, NextResponse } from 'next/server';
import { getAgencySettings, getAuditById } from '@/lib/db';
import { renderReportHtml } from '@/lib/report/template';
import { ReportSlots } from '@/lib/report/types';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const audit = getAuditById(Number(id));
  if (!audit || !audit.slots_json) {
    return new NextResponse('Audit report not ready', { status: 404 });
  }
  const slots = JSON.parse(audit.slots_json) as ReportSlots;
  const agency = getAgencySettings();
  const html = renderReportHtml(slots, agency, { inlineLocalAssets: false });

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
