import { NextRequest, NextResponse } from 'next/server';
import { deleteAuditAndCleanup, getAuditById, getClientById, updateAuditSlots } from '@/lib/db';
import { enforceReportSlotLimits, ReportSlots } from '@/lib/report/types';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auditId = Number(id);
  const audit = getAuditById(auditId);
  if (!audit) {
    return NextResponse.json({ error: 'Audit not found' }, { status: 404 });
  }
  const clientData = getClientById(audit.client_id);

  return NextResponse.json({
    audit: {
      id: audit.id,
      client_id: audit.client_id,
      url: audit.url,
      status: audit.status,
      progress_message: audit.progress_message,
      progress_pct: audit.progress_pct,
      overall_score: audit.overall_score,
      created_at: audit.created_at,
      completed_at: audit.completed_at,
      slots: audit.slots_json ? JSON.parse(audit.slots_json) : null,
      rawData: audit.raw_data_json ? JSON.parse(audit.raw_data_json) : null,
      logs: audit.logs_json ? JSON.parse(audit.logs_json) : [],
    },
    client: clientData?.client ?? null,
    clientAudits: clientData?.audits.map((a) => ({
      id: a.id,
      overall_score: a.overall_score,
      status: a.status,
      created_at: a.created_at,
    })) ?? [],
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auditId = Number(id);
  const audit = getAuditById(auditId);
  if (!audit) {
    return NextResponse.json({ error: 'Audit not found' }, { status: 404 });
  }
  const body = (await req.json()) as { slots?: ReportSlots };
  if (!body.slots) {
    return NextResponse.json({ error: 'slots payload required' }, { status: 400 });
  }
  const clamped = enforceReportSlotLimits(body.slots);
  const updated = updateAuditSlots(auditId, clamped);
  return NextResponse.json({
    ok: true,
    slots: updated?.slots_json ? JSON.parse(updated.slots_json) : clamped,
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  deleteAuditAndCleanup(Number(id));
  return NextResponse.json({ ok: true, deleted: true });
}
