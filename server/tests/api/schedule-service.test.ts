import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../../src/config/config';
import { MSG } from '../../src/config/rules';
import { DBController } from '../../src/datastore/database/DBController';
import { RepositoryInterface } from '../../src/datastore/repos-interface/RepositoryInterface';
import {
  ALEX, FRIDGE, HVAC, HVAC_FILTER_TASK, SAM, SAM_HEATER, SAM_TASK, addDaysIso, buildApp, loggedIn, resetTestDatabase, todayInNewYork,
} from '../helpers/apiClient';
import { sql } from '../helpers/db';
import { makeJpeg, makePdf } from '../helpers/images';

beforeEach(resetTestDatabase);
afterAll(() => DBController.shutdown());

describe('API AHMA-06 Create Maintenance Schedule', () => {
  it('API-06-01 saves the task and it appears in the Maintenance Schedule list', async () => {
    const alex = await loggedIn(buildApp());
    const firstDueDate = addDaysIso(todayInNewYork(), 10);
    const started = Date.now();
    const res = await alex.post('/api/tasks').send({ applianceId: FRIDGE, description: 'Replace water filter', frequencyDays: '180', firstDueDate, priority: 'Low' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.status).toBe(201);
    expect(res.body.nextDueDate).toBe(firstDueDate);
    const list = await alex.get('/api/tasks');
    const task = list.body.tasks.find((t: { taskId: string }) => t.taskId === res.body.taskId);
    expect(task).toMatchObject({ applianceName: 'Kitchen refrigerator', description: 'Replace water filter', frequencyDays: 180, nextDueDate: firstDueDate, priority: 'Low', status: 'Active' });
  });

  it("API-06-02 today is allowed; yesterday is not (in the homeowner's time zone)", async () => {
    const alex = await loggedIn(buildApp());
    const today = todayInNewYork();
    const ok = await alex.post('/api/tasks').send({ applianceId: HVAC, description: 'Check thermostat', frequencyDays: 30, firstDueDate: today, priority: 'High' });
    expect(ok.status).toBe(201);
    const past = await alex.post('/api/tasks').send({ applianceId: HVAC, description: 'Check thermostat', frequencyDays: 30, firstDueDate: addDaysIso(today, -1), priority: 'High' });
    expect(past.status).toBe(400);
    expect(past.body.fieldErrors.firstDueDate).toBe(MSG.schedule.dueDateInvalid);
  });

  it('API-06-03 E.1/E.3: invalid frequency and blank fields are highlighted, nothing saved', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/tasks').send({ applianceId: HVAC, description: '', frequencyDays: '0', firstDueDate: '', priority: '' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['description', 'firstDueDate', 'frequencyDays', 'priority']);
    expect(await sql('SELECT 1 FROM maintenance_task')).toHaveLength(3);
  });

  it("API-06-04 MC-04: a schedule for another homeowner's appliance is answered as not found", async () => {
    const sam = await loggedIn(buildApp(), SAM);
    const res = await sam.post('/api/tasks').send({ applianceId: HVAC, description: 'Sneaky task', frequencyDays: 30, firstDueDate: addDaysIso(todayInNewYork(), 1), priority: 'High' });
    expect(res.status).toBe(404);
    expect(await sql("SELECT 1 FROM maintenance_task WHERE description = 'Sneaky task'")).toHaveLength(0);
    const list = await sam.get('/api/tasks');
    expect(list.body.tasks.map((t: { taskId: string }) => t.taskId)).toEqual([SAM_TASK]);
  });

  it('API-06-05 the database enforces frequency > 0 and the allowed priorities', async () => {
    await expect(sql(`INSERT INTO maintenance_task (appliance_id, description, frequency_days, next_due_date, priority) VALUES ($1, 'x', 0, '2027-01-01', 'High')`, [HVAC])).rejects.toThrow();
    await expect(sql(`INSERT INTO maintenance_task (appliance_id, description, frequency_days, next_due_date, priority) VALUES ($1, 'x', 5, '2027-01-01', 'Urgent')`, [HVAC])).rejects.toThrow();
    await expect(sql(`UPDATE homeowner SET failed_login_count = 6`)).rejects.toThrow();
    await expect(sql(`INSERT INTO homeowner (full_name, email, password_hash) VALUES ('X', 'alex.sample@example.com', 'h')`)).rejects.toThrow();
  });
});

describe('API AHMA-07 Record Completed Service', () => {
  it('API-07-01 the HVAC filter example: completed 2026-11-04, next due 2027-02-02, both writes saved', async () => {
    const alex = await loggedIn(buildApp());
    const started = Date.now();
    const res = await alex.post('/api/services').field('taskId', HVAC_FILTER_TASK).field('completionDate', '2026-11-04').field('performedBy', 'Self');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.status).toBe(201);
    expect(res.body.nextDueDate).toBe('2027-02-02');
    const [task] = await sql<{ next_due_date: string }>('SELECT next_due_date::text FROM maintenance_task WHERE task_id = $1', [HVAC_FILTER_TASK]);
    expect(task.next_due_date).toBe('2027-02-02');
    const [record] = await sql<{ task_id: string; appliance_id: string; performed_by: string; cost: string | null }>('SELECT task_id, appliance_id, performed_by, cost FROM service_record');
    expect(record).toEqual({ task_id: HVAC_FILTER_TASK, appliance_id: HVAC, performed_by: 'Self', cost: null });
  });

  it('API-07-02 A.1: a service provider with cost, notes and a PDF receipt', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/services').field('taskId', HVAC_FILTER_TASK).field('completionDate', todayInNewYork())
      .field('performedBy', 'Service Provider').field('providerName', 'Cool Air Services').field('cost', '149.50')
      .field('notes', '<b>Replaced</b> the filter').attach('attachment', makePdf(), { filename: 'invoice.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(201);
    const [record] = await sql<{ provider_name: string; cost: string; notes: string; attachment_url: string }>('SELECT provider_name, cost, notes, attachment_url FROM service_record');
    expect(record).toMatchObject({ provider_name: 'Cool Air Services', cost: '149.50', notes: '<b>Replaced</b> the filter' });
    const file = await alex.get(record.attachment_url);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    const sam = await loggedIn(buildApp(), SAM);
    expect((await sam.get(record.attachment_url)).status).toBe(404);
  });

  it('API-07-03 A.2: a repair has no next due date and changes no task', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/services').field('applianceId', FRIDGE).field('completionDate', '2026-10-01').field('performedBy', 'Self')
      .attach('attachment', makeJpeg(700, 500), { filename: 'receipt.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    expect(res.body.nextDueDate).toBeNull();
    const [record] = await sql<{ task_id: string | null; appliance_id: string }>('SELECT task_id, appliance_id FROM service_record');
    expect(record).toEqual({ task_id: null, appliance_id: FRIDGE });
    const [task] = await sql<{ next_due_date: string }>('SELECT next_due_date::text FROM maintenance_task WHERE task_id = $1', [HVAC_FILTER_TASK]);
    expect(task.next_due_date).toBe('2027-01-15');
  });

  it('API-07-04 E.1/E.2: future date, cost, provider, notes and a fake attachment are highlighted', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/services').field('taskId', HVAC_FILTER_TASK).field('completionDate', addDaysIso(todayInNewYork(), 1))
      .field('performedBy', 'Service Provider').field('providerName', '').field('cost', '100000').field('notes', 'n'.repeat(501))
      .attach('attachment', Buffer.from('MZ not really a pdf'), { filename: 'invoice.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['attachment', 'completionDate', 'cost', 'notes', 'providerName']);
    expect(await sql('SELECT 1 FROM service_record')).toHaveLength(0);
  });

  it("API-07-05 MC-04: another homeowner's task or appliance is answered as not found", async () => {
    const sam = await loggedIn(buildApp(), SAM);
    expect((await sam.post('/api/services').field('taskId', HVAC_FILTER_TASK).field('completionDate', '2026-11-04').field('performedBy', 'Self')).status).toBe(404);
    expect((await sam.post('/api/services').field('applianceId', HVAC).field('completionDate', '2026-11-04').field('performedBy', 'Self')).status).toBe(404);
    expect((await sam.post('/api/services').field('taskId', SAM_TASK).field('completionDate', '2026-11-04').field('performedBy', 'Self')).status).toBe(201);
    expect((await sam.post('/api/services').field('applianceId', SAM_HEATER).field('completionDate', '2026-11-04').field('performedBy', 'Self')).status).toBe(201);
  });

  it('API-07-06 E.3: the record and the task update run in one transaction (both or neither)', async () => {
    const repo = new RepositoryInterface();
    await expect(repo.saveServiceAndUpdateTask({
      taskId: HVAC_FILTER_TASK, applianceId: HVAC, completionDate: '2026-11-04', performedBy: 'Self',
      providerName: null, cost: null, notes: null, attachmentUrl: null,
    }, 'not-a-date')).rejects.toThrow();
    expect(await sql('SELECT 1 FROM service_record')).toHaveLength(0);
    const [task] = await sql<{ next_due_date: string }>('SELECT next_due_date::text FROM maintenance_task WHERE task_id = $1', [HVAC_FILTER_TASK]);
    expect(task.next_due_date).toBe('2027-01-15');
  });

  it('API-07-07 E.3: when the database write fails, no stored attachment is left without a record', async () => {
    const app = buildApp();
    const alex = await loggedIn(app);
    // Make the transaction fail: a constraint that refuses every new service record.
    await sql('ALTER TABLE service_record ADD CONSTRAINT test_refuse CHECK (false) NOT VALID');
    const res = await alex.post('/api/services').field('taskId', HVAC_FILTER_TASK).field('completionDate', '2026-11-04').field('performedBy', 'Self')
      .attach('attachment', makePdf(), { filename: 'invoice.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe(MSG.service.serverError);
    expect(JSON.stringify(res.body)).not.toMatch(/constraint|INSERT|service_record|\/home\//i);
    const folder = path.join(config.uploadDir, 'attachments', ALEX.userId);
    expect(existsSync(folder) ? readdirSync(folder) : []).toHaveLength(0);
    const [task] = await sql<{ next_due_date: string }>('SELECT next_due_date::text FROM maintenance_task WHERE task_id = $1', [HVAC_FILTER_TASK]);
    expect(task.next_due_date).toBe('2027-01-15');
  });
});
