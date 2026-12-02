// npm run db:reset — recreates the tables (db/schema.sql) and loads the sample data (db/sample-data.json).
// Use --test to reset the test database (TEST_DATABASE_URL) instead of the development database.
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { createPasswordHash } from '../src/applogic/passwordHasher';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = readFileSync(path.join(here, 'schema.sql'), 'utf8');

interface SampleData {
  homeowners: Array<{ userId: string; fullName: string; email: string; password: string; twoFactorEnabled: boolean }>;
  appliances: Array<{
    applianceId: string; userId: string; name: string; type: string | null; brand: string | null;
    model: string | null; dateAcquired: string | null; warrantyMonths: number;
  }>;
  tasks: Array<{
    taskId: string; applianceId: string; description: string; frequencyDays: number; nextDueDate: string; priority: string;
  }>;
}

const sample: SampleData = JSON.parse(readFileSync(path.join(here, 'sample-data.json'), 'utf8'));

// Hashing is slow on purpose; hash the demo passwords once per process.
const hashes = new Map<string, Promise<string>>();
function hashFor(password: string): Promise<string> {
  if (!hashes.has(password)) hashes.set(password, createPasswordHash(password));
  return hashes.get(password)!;
}

const empty = (v: string | null) => (v === null || v.trim() === '' ? null : v);

/** Drops and recreates all tables and loads the sample data. Optionally empties an upload folder. */
export async function resetDatabase(databaseUrl: string, uploadDir?: string): Promise<void> {
  if (!databaseUrl) throw new Error('No database connection string. Set DATABASE_URL / TEST_DATABASE_URL in .env.');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('SET client_min_messages TO warning');
    await client.query('BEGIN');
    await client.query(schemaSql);
    for (const h of sample.homeowners) {
      await client.query(
        `INSERT INTO homeowner (user_id, full_name, email, password_hash, two_factor_enabled)
         VALUES ($1, $2, lower($3), $4, $5)`,
        [h.userId, h.fullName, h.email, await hashFor(h.password), h.twoFactorEnabled],
      );
    }
    for (const a of sample.appliances) {
      await client.query(
        `INSERT INTO appliance (appliance_id, user_id, name, type, brand, model, date_acquired, warranty_months, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Active')`,
        [a.applianceId, a.userId, a.name, empty(a.type), empty(a.brand), empty(a.model), a.dateAcquired, a.warrantyMonths],
      );
    }
    for (const t of sample.tasks) {
      await client.query(
        `INSERT INTO maintenance_task (task_id, appliance_id, description, frequency_days, next_due_date, priority, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'Active')`,
        [t.taskId, t.applianceId, t.description, t.frequencyDays, t.nextDueDate, t.priority],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const useTest = process.argv.includes('--test');
  if (useTest) process.env.NODE_ENV = 'test';
  const { config } = await import('../src/config/config');
  const started = Date.now();
  try {
    await resetDatabase(config.databaseUrl, config.uploadDir);
    console.log(
      `Database ${useTest ? '(test) ' : ''}reset: ${sample.homeowners.length} homeowners, ` +
        `${sample.appliances.length} appliances, ${sample.tasks.length} tasks loaded in ${Date.now() - started} ms.`,
    );
  } catch (error) {
    console.error(`Database reset failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
