// DBController (package Database): Singleton.
// The only class that contains SQL (apart from the schema and sample-data scripts)
// and the only class that stores files. Every query is parameterized.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { config } from '../../config/config';
import type {
  NewAppliance,
  NewDiagnosis,
  NewHomeowner,
  NewServiceRecord,
  NewTask,
  StoredFile,
  TaskSummary,
} from '../../types';
import { AIDiagnosis } from './AIDiagnosis';
import { Appliance } from './Appliance';
import { Homeowner } from './Homeowner';
import { MaintenanceTask, type Priority } from './MaintenanceTask';
import { ServiceRecord, type PerformedBy } from './ServiceRecord';
import { Session, type SessionState } from './Session';

// Return DATE columns as plain 'YYYY-MM-DD' strings so that no time zone shifts a calendar date.
pg.types.setTypeParser(1082, (value: string) => value);

/** Anything that can run a query: the pool or a client inside a transaction. */
export interface Queryable {
  query: pg.Pool['query'];
}

export type FileKind = 'images' | 'attachments';

const FILE_NAME = /^[a-f0-9]{32}\.(jpg|png|pdf)$/;
const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };

export class DBController {
  private static instance: DBController | null = null;

  private readonly pool: pg.Pool;
  private readonly uploadDir: string;

  private constructor(databaseUrl: string, uploadDir: string) {
    this.pool = new pg.Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5000 });
    // An idle client error must not crash the server; the next query reports it.
    this.pool.on('error', () => undefined);
    this.uploadDir = uploadDir;
  }

  static getInstance(): DBController {
    if (!DBController.instance) {
      DBController.instance = new DBController(config.databaseUrl, config.uploadDir);
    }
    return DBController.instance;
  }

  /** Closes the connection pool (used when the server or a test run stops). */
  static async shutdown(): Promise<void> {
    if (DBController.instance) {
      const { pool } = DBController.instance;
      DBController.instance = null;
      await pool.end();
    }
  }

  /** Runs the work in one database transaction: everything is committed or nothing is. */
  async runInTransaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  // ---------- Homeowner ----------

  async findHomeownerByEmail(email: string): Promise<Homeowner | null> {
    const { rows } = await this.pool.query(
      `SELECT user_id, full_name, email, password_hash, two_factor_enabled, failed_login_count,
              locked_until, last_login_at
         FROM homeowner WHERE lower(email) = lower($1)`,
      [email],
    );
    const r = rows[0];
    if (!r) return null;
    return new Homeowner(
      r.user_id, r.full_name, r.email, r.password_hash, r.two_factor_enabled,
      r.failed_login_count, r.locked_until, r.last_login_at,
    );
  }

  async findHomeownerById(userId: string): Promise<Homeowner | null> {
    const { rows } = await this.pool.query(
      `SELECT user_id, full_name, email, password_hash, two_factor_enabled, failed_login_count,
              locked_until, last_login_at
         FROM homeowner WHERE user_id = $1`,
      [userId],
    );
    const r = rows[0];
    if (!r) return null;
    return new Homeowner(
      r.user_id, r.full_name, r.email, r.password_hash, r.two_factor_enabled,
      r.failed_login_count, r.locked_until, r.last_login_at,
    );
  }

  async insertHomeowner(details: NewHomeowner): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO homeowner (full_name, email, password_hash, two_factor_enabled)
       VALUES ($1, lower($2), $3, $4)`,
      [details.fullName, details.email, details.passwordHash, details.twoFactorEnabled],
    );
    return result.rowCount === 1;
  }

  async updateFailedLogins(email: string, failedLoginCount: number): Promise<boolean> {
    const result = await this.pool.query(
      'UPDATE homeowner SET failed_login_count = $2 WHERE lower(email) = lower($1)',
      [email, failedLoginCount],
    );
    return result.rowCount === 1;
  }

  async updateLockedUntil(email: string, lockedUntil: Date | null): Promise<boolean> {
    const result = await this.pool.query(
      'UPDATE homeowner SET locked_until = $2 WHERE lower(email) = lower($1)',
      [email, lockedUntil],
    );
    return result.rowCount === 1;
  }

  async updateLastLogin(email: string, loginTime: Date): Promise<boolean> {
    const result = await this.pool.query(
      'UPDATE homeowner SET last_login_at = $2 WHERE lower(email) = lower($1)',
      [email, loginTime],
    );
    return result.rowCount === 1;
  }

  // ---------- Session ----------

  async insertSession(userId: string, createdAt: Date, expiresAt: Date): Promise<string> {
    const { rows } = await this.pool.query(
      `INSERT INTO session (user_id, created_at, expires_at, state)
       VALUES ($1, $2, $3, 'active') RETURNING session_id`,
      [userId, createdAt, expiresAt],
    );
    return rows[0].session_id as string;
  }

  async findSessionById(sessionId: string): Promise<Session | null> {
    const { rows } = await this.pool.query(
      'SELECT session_id, user_id, created_at, expires_at, state FROM session WHERE session_id = $1',
      [sessionId],
    );
    const r = rows[0];
    if (!r) return null;
    return new Session(r.session_id, r.user_id, r.created_at, r.expires_at, r.state as SessionState);
  }

  async updateSessionState(sessionId: string, state: SessionState): Promise<boolean> {
    const result = await this.pool.query('UPDATE session SET state = $2 WHERE session_id = $1', [sessionId, state]);
    return result.rowCount === 1;
  }

  // ---------- Appliance ----------

  async insertAppliance(userId: string, details: NewAppliance): Promise<string> {
    const { rows } = await this.pool.query(
      `INSERT INTO appliance (user_id, name, type, brand, model, date_acquired, warranty_months, photo_url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Active') RETURNING appliance_id`,
      [
        userId, details.name, details.type, details.brand, details.model,
        details.dateAcquired, details.warrantyMonths, details.photoUrl,
      ],
    );
    return rows[0].appliance_id as string;
  }

  async findApplianceById(applianceId: string): Promise<Appliance | null> {
    const { rows } = await this.pool.query(
      `SELECT appliance_id, user_id, name, type, brand, model, date_acquired, warranty_months, photo_url, status
         FROM appliance WHERE appliance_id = $1`,
      [applianceId],
    );
    const r = rows[0];
    return r ? DBController.toAppliance(r) : null;
  }

  async findAppliancesByUserId(userId: string): Promise<Appliance[]> {
    const { rows } = await this.pool.query(
      `SELECT appliance_id, user_id, name, type, brand, model, date_acquired, warranty_months, photo_url, status
         FROM appliance WHERE user_id = $1 ORDER BY lower(name), appliance_id`,
      [userId],
    );
    return rows.map(DBController.toAppliance);
  }

  // ---------- AIDiagnosis ----------

  async insertDiagnosis(details: NewDiagnosis): Promise<AIDiagnosis> {
    const { rows } = await this.pool.query(
      `INSERT INTO ai_diagnosis (appliance_id, symptom, probable_cause, recommended_step, safety_critical)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING diagnosis_id, appliance_id, symptom, probable_cause, recommended_step, safety_critical, created_at`,
      [details.applianceId, details.symptom, details.probableCause, details.recommendedStep, details.safetyCritical],
    );
    const r = rows[0];
    return new AIDiagnosis(
      r.diagnosis_id, r.appliance_id, r.symptom, r.probable_cause, r.recommended_step, r.safety_critical, r.created_at,
    );
  }

  // ---------- MaintenanceTask ----------

  async insertTask(details: NewTask): Promise<string> {
    const { rows } = await this.pool.query(
      `INSERT INTO maintenance_task (appliance_id, description, frequency_days, next_due_date, priority, status)
       VALUES ($1, $2, $3, $4, $5, 'Active') RETURNING task_id`,
      [details.applianceId, details.description, details.frequencyDays, details.nextDueDate, details.priority],
    );
    return rows[0].task_id as string;
  }

  async findTaskById(taskId: string): Promise<MaintenanceTask | null> {
    const { rows } = await this.pool.query(
      `SELECT task_id, appliance_id, description, frequency_days, next_due_date, priority, status
         FROM maintenance_task WHERE task_id = $1`,
      [taskId],
    );
    const r = rows[0];
    if (!r) return null;
    return new MaintenanceTask(
      r.task_id, r.appliance_id, r.description, r.frequency_days, r.next_due_date, r.priority as Priority, r.status,
    );
  }

  async findTasksByUserId(userId: string): Promise<TaskSummary[]> {
    const { rows } = await this.pool.query(
      `SELECT t.task_id, t.appliance_id, a.name AS appliance_name, t.description, t.frequency_days,
              t.next_due_date, t.priority, t.status
         FROM maintenance_task t JOIN appliance a ON a.appliance_id = t.appliance_id
        WHERE a.user_id = $1
        ORDER BY t.next_due_date, lower(a.name), t.task_id`,
      [userId],
    );
    return rows.map((r) => ({
      taskId: r.task_id,
      applianceId: r.appliance_id,
      applianceName: r.appliance_name,
      description: r.description,
      frequencyDays: r.frequency_days,
      nextDueDate: r.next_due_date,
      priority: r.priority,
      status: r.status,
    }));
  }

  async updateNextDueDate(taskId: string, nextDueDate: string, tx: Queryable = this.pool): Promise<boolean> {
    const result = await tx.query('UPDATE maintenance_task SET next_due_date = $2 WHERE task_id = $1', [
      taskId,
      nextDueDate,
    ]);
    if (result.rowCount !== 1) throw new Error('Task to update was not found.');
    return true;
  }

  // ---------- ServiceRecord ----------

  async insertServiceRecord(details: NewServiceRecord, tx: Queryable = this.pool): Promise<ServiceRecord> {
    const { rows } = await tx.query(
      `INSERT INTO service_record
         (task_id, appliance_id, completion_date, performed_by, provider_name, cost, notes, attachment_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING service_id, task_id, appliance_id, completion_date, performed_by, provider_name, cost, notes,
                 attachment_url`,
      [
        details.taskId, details.applianceId, details.completionDate, details.performedBy,
        details.providerName, details.cost, details.notes, details.attachmentUrl,
      ],
    );
    const r = rows[0];
    return new ServiceRecord(
      r.service_id, r.task_id, r.appliance_id, r.completion_date, r.performed_by as PerformedBy,
      r.provider_name, r.cost, r.notes, r.attachment_url,
    );
  }

  /** Is the stored file referenced by a record that belongs to this homeowner? */
  async isFileReferencedByUser(userId: string, fileUrl: string): Promise<boolean> {
    const { rows } = await this.pool.query(
      `SELECT 1 FROM appliance WHERE user_id = $1 AND photo_url = $2
       UNION ALL
       SELECT 1 FROM service_record s JOIN appliance a ON a.appliance_id = s.appliance_id
        WHERE a.user_id = $1 AND s.attachment_url = $2
       LIMIT 1`,
      [userId, fileUrl],
    );
    return rows.length > 0;
  }

  // ---------- Files (private storage outside any public web folder) ----------

  async storeImage(image: Buffer, extension: 'jpg' | 'png', userId: string): Promise<string> {
    return this.storeFile('images', image, extension, userId);
  }

  async storeAttachment(attachment: Buffer, extension: 'jpg' | 'png' | 'pdf', userId: string): Promise<string> {
    return this.storeFile('attachments', attachment, extension, userId);
  }

  async deleteStoredFile(fileUrl: string, userId: string): Promise<void> {
    const location = this.locate(fileUrl, userId);
    if (location) await unlink(location.filePath).catch(() => undefined);
  }

  async readStoredFile(fileUrl: string, userId: string): Promise<StoredFile | null> {
    const location = this.locate(fileUrl, userId);
    if (!location) return null;
    try {
      const data = await readFile(location.filePath);
      return { data, contentType: location.contentType };
    } catch {
      return null;
    }
  }

  private async storeFile(kind: FileKind, data: Buffer, extension: string, userId: string): Promise<string> {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('Invalid owner.');
    const name = `${randomBytes(16).toString('hex')}.${extension}`;
    const folder = path.join(this.uploadDir, kind, userId.toLowerCase());
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await writeFile(path.join(folder, name), data, { mode: 0o600, flag: 'wx' });
    return `/api/files/${kind}/${name}`;
  }

  /** Maps a file URL to its private path inside the owner's folder, or null when the URL is not valid. */
  private locate(fileUrl: string, userId: string): { filePath: string; contentType: string } | null {
    const match = /^\/api\/files\/(images|attachments)\/([^/]+)$/.exec(fileUrl);
    if (!match || !FILE_NAME.test(match[2]) || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
    const extension = match[2].split('.')[1];
    return {
      filePath: path.join(this.uploadDir, match[1], userId.toLowerCase(), match[2]),
      contentType: CONTENT_TYPES[extension],
    };
  }

  private static toAppliance(r: Record<string, any>): Appliance {
    return new Appliance(
      r.appliance_id, r.user_id, r.name, r.type, r.brand, r.model, r.date_acquired,
      r.warranty_months, r.photo_url, r.status,
    );
  }
}
