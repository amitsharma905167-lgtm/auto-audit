import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DEFAULT_AGENCY_SETTINGS } from './report/defaults';
import { AgencySettingsData, ReportSlots } from './report/types';
import { RawAuditData } from './audit/types';

export type ClientStatus = 'New' | 'Audit Sent' | 'Follow-up' | 'Converted' | 'Lost';

export interface ClientRow {
  id: number;
  business_name: string;
  website_url: string;
  hostname: string;
  contact_person: string;
  phone: string;
  email: string;
  city: string;
  notes: string;
  status: ClientStatus;
  created_at: string;
  updated_at: string;
  latest_score?: number | null;
  latest_audit_id?: number | null;
  latest_audit_date?: string | null;
  audit_count?: number;
}

export interface AuditRow {
  id: number;
  client_id: number;
  url: string;
  status: 'running' | 'completed' | 'failed';
  progress_message: string;
  progress_pct: number;
  overall_score: number | null;
  raw_data_json: string | null;
  slots_json: string | null;
  logs_json: string | null;
  created_at: string;
  completed_at: string | null;
}

interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): { lastInsertRowid: number | bigint; changes: number };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}

let dbInstance: SqliteDb | null = null;

export function getDb(): SqliteDb {
  if (dbInstance) return dbInstance;

  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'audit-crm.db');

  // Dynamic require keeps Next.js webpack from trying to bundle node:sqlite at build time
  const req = createRequire(import.meta.url);
  const { DatabaseSync } = req('node:sqlite') as { DatabaseSync: new (p: string) => SqliteDb };
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_name TEXT NOT NULL,
      website_url TEXT NOT NULL,
      hostname TEXT NOT NULL,
      contact_person TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      city TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL,
      url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      progress_message TEXT DEFAULT 'Starting audit…',
      progress_pct INTEGER DEFAULT 0,
      overall_score INTEGER,
      raw_data_json TEXT,
      slots_json TEXT,
      logs_json TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS agency_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      settings_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const existingSettings = db.prepare('SELECT id, settings_json FROM agency_settings WHERE id = 1').get() as
    | { id: number; settings_json: string }
    | undefined;
  if (!existingSettings) {
    db.prepare('INSERT INTO agency_settings (id, settings_json, updated_at) VALUES (1, ?, ?)').run(
      JSON.stringify(DEFAULT_AGENCY_SETTINGS),
      new Date().toISOString()
    );
  } else {
    try {
      const parsed = JSON.parse(existingSettings.settings_json) as Partial<AgencySettingsData>;
      if (parsed.agency_tagline === 'Win The Digital Game') {
        parsed.agency_tagline = DEFAULT_AGENCY_SETTINGS.agency_tagline;
        db.prepare('UPDATE agency_settings SET settings_json = ?, updated_at = ? WHERE id = 1').run(
          JSON.stringify(parsed),
          new Date().toISOString()
        );
      }
    } catch {
      // ignore malformed JSON
    }
  }

  dbInstance = db;
  return db;
}

export function getAgencySettings(): AgencySettingsData {
  const db = getDb();
  const row = db.prepare('SELECT settings_json FROM agency_settings WHERE id = 1').get() as
    | { settings_json: string }
    | undefined;
  if (!row) return DEFAULT_AGENCY_SETTINGS;
  try {
    return JSON.parse(row.settings_json) as AgencySettingsData;
  } catch {
    return DEFAULT_AGENCY_SETTINGS;
  }
}

export function saveAgencySettings(settings: AgencySettingsData): AgencySettingsData {
  const db = getDb();
  db.prepare('UPDATE agency_settings SET settings_json = ?, updated_at = ? WHERE id = 1').run(
    JSON.stringify(settings),
    new Date().toISOString()
  );
  return settings;
}

export function listClients(filters?: {
  q?: string;
  status?: string;
  minScore?: number;
  maxScore?: number;
}): ClientRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT a.overall_score FROM audits a WHERE a.client_id = c.id AND a.status = 'completed' ORDER BY a.id DESC LIMIT 1) AS latest_score,
        (SELECT a.id FROM audits a WHERE a.client_id = c.id ORDER BY a.id DESC LIMIT 1) AS latest_audit_id,
        (SELECT a.created_at FROM audits a WHERE a.client_id = c.id ORDER BY a.id DESC LIMIT 1) AS latest_audit_date,
        (SELECT COUNT(*) FROM audits a WHERE a.client_id = c.id) AS audit_count
       FROM clients c
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all() as ClientRow[];

  return rows.filter((r) => {
    if (filters?.status && filters.status !== 'All' && r.status !== filters.status) return false;
    if (filters?.q) {
      const needle = filters.q.toLowerCase();
      const hay = `${r.business_name} ${r.hostname} ${r.city} ${r.contact_person} ${r.email}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (typeof filters?.minScore === 'number' && !Number.isNaN(filters.minScore)) {
      if (r.latest_score === null || r.latest_score === undefined || r.latest_score < filters.minScore) return false;
    }
    if (typeof filters?.maxScore === 'number' && !Number.isNaN(filters.maxScore)) {
      if (r.latest_score === null || r.latest_score === undefined || r.latest_score > filters.maxScore) return false;
    }
    return true;
  });
}

export function getClientById(id: number): { client: ClientRow; audits: AuditRow[] } | null {
  const db = getDb();
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as ClientRow | undefined;
  if (!client) return null;
  const audits = db
    .prepare('SELECT * FROM audits WHERE client_id = ? ORDER BY id DESC')
    .all(id) as AuditRow[];
  return { client, audits };
}

export function findOrCreateClient(input: {
  businessName?: string;
  websiteUrl: string;
  hostname: string;
  city?: string;
}): ClientRow {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM clients WHERE LOWER(hostname) = LOWER(?) ORDER BY id DESC LIMIT 1')
    .get(input.hostname) as ClientRow | undefined;
  const now = new Date().toISOString();

  if (existing) {
    const newName = input.businessName?.trim() || existing.business_name;
    const newCity = input.city?.trim() || existing.city;
    db.prepare('UPDATE clients SET business_name = ?, city = ?, website_url = ?, updated_at = ? WHERE id = ?').run(
      newName,
      newCity,
      input.websiteUrl,
      now,
      existing.id
    );
    return db.prepare('SELECT * FROM clients WHERE id = ?').get(existing.id) as ClientRow;
  }

  const res = db
    .prepare(
      `INSERT INTO clients (business_name, website_url, hostname, city, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'New', ?, ?)`
    )
    .run(
      input.businessName?.trim() || input.hostname,
      input.websiteUrl,
      input.hostname,
      input.city?.trim() || '',
      now,
      now
    );

  return db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(res.lastInsertRowid)) as ClientRow;
}

export function createAuditRecord(clientId: number, url: string): AuditRow {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO audits (client_id, url, status, progress_message, progress_pct, created_at)
       VALUES (?, ?, 'running', 'Initializing audit…', 5, ?)`
    )
    .run(clientId, url, now);
  return db.prepare('SELECT * FROM audits WHERE id = ?').get(Number(res.lastInsertRowid)) as AuditRow;
}

export function updateAuditProgress(auditId: number, message: string, pct: number) {
  const db = getDb();
  db.prepare('UPDATE audits SET progress_message = ?, progress_pct = ? WHERE id = ?').run(message, pct, auditId);
}

export function saveRawAuditArtifacts(auditId: number, rawData: RawAuditData): void {
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
    const rawDir = path.join(dataDir, 'audits', String(auditId), 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    fs.writeFileSync(path.join(rawDir, 'onpage.json'), JSON.stringify(rawData.crawl, null, 2));
    fs.writeFileSync(path.join(rawDir, 'serper.json'), JSON.stringify(rawData.serper, null, 2));
    fs.writeFileSync(path.join(rawDir, 'pagespeed.json'), JSON.stringify(rawData.pagespeed, null, 2));
    fs.writeFileSync(
      path.join(rawDir, 'checks.json'),
      JSON.stringify({ overallScore: rawData.overallScore, checks: rawData.checks }, null, 2)
    );
    fs.writeFileSync(path.join(rawDir, 'full_raw.json'), JSON.stringify(rawData, null, 2));
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

export function completeAuditRecord(
  auditId: number,
  clientId: number,
  overallScore: number | null,
  rawData: RawAuditData,
  slots: ReportSlots
) {
  const db = getDb();
  const now = new Date().toISOString();

  // Strip duplicate base64 screenshots from raw_data_json (already kept in slots_json until PDF download)
  const compactRaw: RawAuditData = {
    ...rawData,
    crawl: {
      ...rawData.crawl,
      desktopScreenshotDataUrl: rawData.crawl.desktopScreenshotDataUrl ? '[embedded-in-slots]' : null,
      mobileScreenshotDataUrl: rawData.crawl.mobileScreenshotDataUrl ? '[embedded-in-slots]' : null,
    },
  };

  db.prepare(
    `UPDATE audits
     SET status = 'completed',
         progress_message = 'Audit complete',
         progress_pct = 100,
         overall_score = ?,
         raw_data_json = ?,
         slots_json = ?,
         logs_json = ?,
         completed_at = ?
     WHERE id = ?`
  ).run(
    overallScore,
    JSON.stringify(compactRaw),
    JSON.stringify(slots),
    JSON.stringify(rawData.logs),
    now,
    auditId
  );

  if (process.env.KEEP_RAW_FILES === 'true') {
    saveRawAuditArtifacts(auditId, rawData);
  }

  // Enrich client contact fields automatically if empty and found in crawl/context
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId) as ClientRow | undefined;
  if (client) {
    const foundPhone = client.phone || rawData.crawl.phones[0] || '';
    const foundEmail = client.email || rawData.crawl.emails[0] || '';
    const inferredName =
      rawData.businessContext?.business_name ||
      rawData.serper?.clientMapsTitle ||
      rawData.crawl.ogSiteName ||
      client.business_name;
    const foundName =
      client.business_name === client.hostname && inferredName ? inferredName : client.business_name;
    db.prepare('UPDATE clients SET business_name = ?, phone = ?, email = ?, updated_at = ? WHERE id = ?').run(
      foundName,
      foundPhone,
      foundEmail,
      now,
      clientId
    );
  }
}

export function deleteAuditAndCleanup(auditId: number): void {
  const db = getDb();
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
    const auditDir = path.join(dataDir, 'audits', String(auditId));
    if (fs.existsSync(auditDir)) {
      fs.rmSync(auditDir, { recursive: true, force: true });
    }
  } catch {
    // ignore fs cleanup error
  }
  db.prepare('DELETE FROM audits WHERE id = ?').run(auditId);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore checkpoint error
  }
}

export function cleanupStaleAudits(maxAgeMinutes = 20): void {
  const db = getDb();
  const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000).toISOString();
  const stale = db
    .prepare(
      `SELECT id FROM audits WHERE status IN ('completed', 'failed') AND COALESCE(completed_at, created_at) < ?`
    )
    .all(cutoff) as Array<{ id: number }>;
  for (const row of stale) {
    deleteAuditAndCleanup(row.id);
  }
}

export function failAuditRecord(auditId: number, errorMessage: string) {
  const db = getDb();
  db.prepare(
    `UPDATE audits SET status = 'failed', progress_message = ?, completed_at = ? WHERE id = ?`
  ).run(errorMessage, new Date().toISOString(), auditId);
}

export function getAuditById(auditId: number): AuditRow | null {
  const db = getDb();
  return (db.prepare('SELECT * FROM audits WHERE id = ?').get(auditId) as AuditRow | undefined) ?? null;
}

export function updateAuditSlots(auditId: number, slots: ReportSlots): AuditRow | null {
  const db = getDb();
  db.prepare('UPDATE audits SET slots_json = ? WHERE id = ?').run(JSON.stringify(slots), auditId);
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
    const cachedPdf = path.join(dataDir, 'audits', String(auditId), 'report.pdf');
    if (fs.existsSync(cachedPdf)) fs.unlinkSync(cachedPdf);
  } catch {
    // ignore cache invalidation error
  }
  return getAuditById(auditId);
}
