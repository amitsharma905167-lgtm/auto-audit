import { NextRequest, NextResponse } from 'next/server';
import { ClientStatus, getClientById, getDb } from '@/lib/db';

const VALID_STATUSES: ClientStatus[] = ['New', 'Audit Sent', 'Follow-up', 'Converted', 'Lost'];

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numId = Number(id);
  if (!Number.isInteger(numId)) {
    return NextResponse.json({ error: 'Invalid client id' }, { status: 400 });
  }
  const data = getClientById(numId);
  if (!data) {
    return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  }
  return NextResponse.json(data);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numId = Number(id);
  if (!Number.isInteger(numId)) {
    return NextResponse.json({ error: 'Invalid client id' }, { status: 400 });
  }
  const existing = getClientById(numId);
  if (!existing) {
    return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  }

  const body = (await req.json()) as Partial<{
    business_name: string;
    website_url: string;
    contact_person: string;
    phone: string;
    email: string;
    city: string;
    notes: string;
    status: ClientStatus;
  }>;

  if (body.status && !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  }

  const c = existing.client;
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE clients
     SET business_name = ?, website_url = ?, contact_person = ?, phone = ?, email = ?, city = ?, notes = ?, status = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    body.business_name ?? c.business_name,
    body.website_url ?? c.website_url,
    body.contact_person ?? c.contact_person,
    body.phone ?? c.phone,
    body.email ?? c.email,
    body.city ?? c.city,
    body.notes ?? c.notes,
    body.status ?? c.status,
    now,
    numId
  );

  return NextResponse.json(getClientById(numId));
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numId = Number(id);
  const db = getDb();
  db.prepare('DELETE FROM audits WHERE client_id = ?').run(numId);
  db.prepare('DELETE FROM clients WHERE id = ?').run(numId);
  return NextResponse.json({ ok: true });
}
