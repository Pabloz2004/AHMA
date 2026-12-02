import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/api/app';
import { AppController } from '../../src/applogic/AppController';
import { MSG } from '../../src/config/rules';
import { DBController } from '../../src/datastore/database/DBController';
import { FakeRepository } from '../helpers/fakeRepository';
import { ALEX, Browser, buildApp, loggedIn, resetTestDatabase } from '../helpers/apiClient';

beforeEach(resetTestDatabase);
afterAll(() => DBController.shutdown());

describe('API security', () => {
  it('API-08-01 CSRF: a state-changing request without the token, or with a wrong one, is refused', async () => {
    const app = buildApp();
    const browser = await new Browser(app).init();
    const missing = await browser.agent.post('/api/login').send({ email: ALEX.email, password: ALEX.password });
    expect(missing.status).toBe(403);
    expect(missing.body.message).toBe(MSG.app.csrfFailed);
    const wrong = await browser.agent.post('/api/login').set('X-CSRF-Token', 'x'.repeat(43)).send({ email: ALEX.email, password: ALEX.password });
    expect(wrong.status).toBe(403);
    const crossSite = await browser.post('/api/login').set('Origin', 'https://evil.example').send({ email: ALEX.email, password: ALEX.password });
    expect(crossSite.status).toBe(403);
  });

  it('API-08-02 a logged-in homeowner is still protected against CSRF on logout and data changes', async () => {
    const browser = await loggedIn(buildApp());
    expect((await browser.agent.post('/api/logout').send({})).status).toBe(403);
    expect((await browser.agent.post('/api/tasks').send({})).status).toBe(403);
    expect((await browser.get('/api/session')).status).toBe(200);
  });

  it('API-08-03 errors never reveal a stack trace, SQL or a file path', async () => {
    const repo = new FakeRepository();
    const secret = 'SELECT * FROM homeowner at /home/server/src/datastore/database/DBController.ts:42';
    for (const op of ['getPasswordHash', 'emailExists', 'findAppliancesByUser'] as const) {
      (repo as unknown as Record<string, () => never>)[op] = () => { throw new Error(secret); };
    }
    AppController.resetForTesting(repo);
    const app = createApp();
    const browser = await new Browser(app).init();
    const login = await browser.login(ALEX.email, ALEX.password);
    expect(login.status).toBe(500);
    expect(login.body.message).toBe(MSG.login.serverError);
    const register = await browser.post('/api/register').send({
      fullName: 'Jamie Tester', email: 'jamie@example.com', password: 'Correct-Horse-Battery-9',
      passwordConfirm: 'Correct-Horse-Battery-9', termsAccepted: true,
    });
    expect(register.status).toBe(500);
    expect(register.body.message).toBe(MSG.app.serverError);
    for (const body of [login.text, register.text]) {
      expect(body).not.toContain('SELECT');
      expect(body).not.toContain('/home/');
      expect(body).not.toMatch(/at .*\.ts:\d+/);
    }
  });

  it('API-08-04 security headers are set and the API is never cached', async () => {
    const res = await request(buildApp()).get('/api/session');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('API-08-05 a forged (unsigned) session cookie is refused', async () => {
    const res = await request(buildApp()).get('/api/tasks').set('Cookie', 'ahma_sid=11111111-1111-4111-8111-111111111111');
    expect(res.status).toBe(401);
  });

  it('API-08-06 file names cannot escape the private folder', async () => {
    const browser = await loggedIn(buildApp());
    for (const path of ['/api/files/images/..%2F..%2F.env', '/api/files/images/%2e%2e', '/api/files/other/abc.jpg']) {
      expect((await browser.get(path)).status).toBe(404);
    }
  });
});

describe('API robustness', () => {
  it('API-08-07 an Origin header that is not a URL ("null") is refused with 403, not 500', async () => {
    const browser = await loggedIn(buildApp());
    const res = await browser.post('/api/tasks').set('Origin', 'null').send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF_FAILED');
    const garbage = await browser.post('/api/tasks').set('Origin', 'not a url').send({});
    expect(garbage.status).toBe(403);
  });

  it('API-08-08 a malformed JSON body gets 400 with its own message', async () => {
    const browser = await loggedIn(buildApp());
    const res = await browser.post('/api/tasks').set('Content-Type', 'application/json').send('{"description": ');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_INPUT', message: MSG.app.unreadableRequest });
  });

  it('API-08-09 ids that are not UUIDs are answered as not found (404), never 500', async () => {
    const browser = await loggedIn(buildApp());
    const today = '2026-01-01';
    const task = await browser.post('/api/tasks').send({ applianceId: 'abc', description: 'x', frequencyDays: 30, firstDueDate: '2999-01-01', priority: 'High' });
    expect(task.status).toBe(404);
    expect(task.body.code).toBe('NOT_FOUND');
    const diagnosis = await browser.post('/api/diagnoses').send({ applianceId: 'abc', symptom: 'Weak airflow' });
    expect(diagnosis.status).toBe(404);
    const service = await browser.post('/api/services').field('taskId', 'abc').field('completionDate', today).field('performedBy', 'Self');
    expect(service.status).toBe(404);
    const repair = await browser.post('/api/services').field('applianceId', 'abc').field('completionDate', today).field('performedBy', 'Self');
    expect(repair.status).toBe(404);
    for (const res of [task, diagnosis, service, repair]) expect(res.body.code).toBe('NOT_FOUND');
  });
});
