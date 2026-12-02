import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DBController } from '../../src/datastore/database/DBController';
import { MSG } from '../../src/config/rules';
import { ALEX, Browser, buildApp, loggedIn, resetTestDatabase } from '../helpers/apiClient';
import { sql } from '../helpers/db';

const newAccount = {
  fullName: 'Jamie Tester',
  email: 'jamie.tester@example.com',
  password: 'Correct-Horse-Battery-9',
  passwordConfirm: 'Correct-Horse-Battery-9',
  twoFactorEnabled: true,
  termsAccepted: true,
};

beforeEach(resetTestDatabase);
afterAll(() => DBController.shutdown());

describe('API AHMA-01 Register', () => {
  it('API-01-01 creates the account with a salted hash and never returns the password', async () => {
    const browser = await new Browser(buildApp()).init();
    const started = Date.now();
    const res = await browser.post('/api/register').send(newAccount);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain(newAccount.password);
    const rows = await sql<{ email: string; password_hash: string; two_factor_enabled: boolean; failed_login_count: number }>(
      'SELECT email, password_hash, two_factor_enabled, failed_login_count FROM homeowner WHERE email = $1', [newAccount.email]);
    expect(rows).toHaveLength(1);
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(rows[0].password_hash).not.toContain(newAccount.password);
    expect(rows[0].two_factor_enabled).toBe(true);
    expect(rows[0].failed_login_count).toBe(0);
    // The new account can log in.
    expect((await browser.login(newAccount.email, newAccount.password)).status).toBe(200);
  });

  it('API-01-02 E.1: an email already registered (in another case) is refused with 409', async () => {
    const browser = await new Browser(buildApp()).init();
    const res = await browser.post('/api/register').send({ ...newAccount, email: 'ALEX.Sample@example.com' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'EMAIL_TAKEN', message: MSG.register.emailTaken, fieldErrors: { email: MSG.register.emailTaken } });
  });

  it('API-01-03 E.2 and the other rules return field errors and create nothing', async () => {
    const browser = await new Browser(buildApp()).init();
    const res = await browser.post('/api/register').send({ ...newAccount, password: 'password1234', passwordConfirm: 'other', termsAccepted: false });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['password', 'passwordConfirm', 'terms']);
    expect(await sql('SELECT 1 FROM homeowner WHERE email = $1', [newAccount.email])).toHaveLength(0);
  });

  it('API-01-04 registration requests are rate limited', async () => {
    const browser = await new Browser(buildApp(undefined, { rateLimit: { windowMinutes: 15, registerMax: 2, loginMax: 100 } })).init();
    await browser.post('/api/register').send({});
    await browser.post('/api/register').send({});
    const third = await browser.post('/api/register').send(newAccount);
    expect(third.status).toBe(429);
    expect(third.body.message).toBe(MSG.app.rateLimited);
  });
});

describe('API AHMA-02 Log In', () => {
  it('API-02-01 sets a signed, HTTP-only, SameSite cookie and creates a 15-minute active session', async () => {
    const browser = await new Browser(buildApp()).init();
    const started = Date.now();
    const res = await browser.login('Alex.Sample@Example.com', ALEX.password);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(res.status).toBe(200);
    const cookie = ([] as string[]).concat(res.headers['set-cookie']).find((c) => c.startsWith('ahma_sid='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/^ahma_sid=s%3A/); // signed value
    expect(JSON.stringify(res.body)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/); // the session id is not in the body
    const sessions = await sql<{ state: string; minutes: number }>(
      `SELECT state, EXTRACT(EPOCH FROM (expires_at - created_at)) / 60 AS minutes FROM session WHERE user_id = $1`, [ALEX.userId]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].state).toBe('active');
    expect(Number(sessions[0].minutes)).toBe(15);
    const [owner] = await sql<{ failed_login_count: number; last_login_at: Date | null }>(
      'SELECT failed_login_count, last_login_at FROM homeowner WHERE user_id = $1', [ALEX.userId]);
    expect(owner.failed_login_count).toBe(0);
    expect(owner.last_login_at).not.toBeNull();
    const me = await browser.get('/api/session');
    expect(me.status).toBe(200);
    expect(me.body.homeowner).toEqual({ fullName: 'Alex Sample', email: 'alex.sample@example.com' });
  });

  it('API-02-02 E.1: blank fields are highlighted', async () => {
    const browser = await new Browser(buildApp()).init();
    const res = await browser.login('', '');
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['email', 'password']);
  });

  it('API-02-03 E.2/E.3: generic message, then lockout on the fifth failure, refusing even the correct password', async () => {
    const browser = await new Browser(buildApp()).init();
    for (let i = 1; i <= 4; i++) {
      const res = await browser.login(ALEX.email, 'Wrong-Password-000');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password.');
    }
    const fifth = await browser.login(ALEX.email, 'Wrong-Password-000');
    expect(fifth.status).toBe(423);
    expect(fifth.body.message).toBe(MSG.login.locked);
    const correct = await browser.login(ALEX.email, ALEX.password);
    expect(correct.status).toBe(423);
    const [row] = await sql<{ failed_login_count: number; locked: boolean }>(
      `SELECT failed_login_count, locked_until > now() + interval '14 minutes' AS locked FROM homeowner WHERE user_id = $1`, [ALEX.userId]);
    expect(row).toEqual({ failed_login_count: 5, locked: true });
    expect(await sql('SELECT 1 FROM session')).toHaveLength(0);
  });

  it('API-02-04 an unknown email gets the same message as a wrong password', async () => {
    const browser = await new Browser(buildApp()).init();
    const unknown = await browser.login('nobody@example.com', ALEX.password);
    const wrong = await browser.login(ALEX.email, 'Wrong-Password-000');
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('API-02-05 after the lock expires the count starts again from 0 and the login works', async () => {
    await sql(`UPDATE homeowner SET failed_login_count = 5, locked_until = now() - interval '1 second' WHERE user_id = $1`, [ALEX.userId]);
    const browser = await new Browser(buildApp()).init();
    expect((await browser.login(ALEX.email, ALEX.password)).status).toBe(200);
    const [row] = await sql<{ failed_login_count: number; locked_until: Date | null }>('SELECT failed_login_count, locked_until FROM homeowner WHERE user_id = $1', [ALEX.userId]);
    expect(row).toEqual({ failed_login_count: 0, locked_until: null });
  });

  it('API-02-06 login requests are rate limited', async () => {
    const browser = await new Browser(buildApp(undefined, { rateLimit: { windowMinutes: 15, registerMax: 100, loginMax: 3 } })).init();
    for (let i = 0; i < 3; i++) await browser.login('nobody@example.com', 'x');
    expect((await browser.login(ALEX.email, ALEX.password)).status).toBe(429);
  });
});

describe('API AHMA-03 Log Out', () => {
  it('API-03-01 ends the session on the server, clears the cookie, and refuses the old session afterwards', async () => {
    const app = buildApp();
    const browser = await loggedIn(app);
    const started = Date.now();
    const res = await browser.post('/api/logout').send({});
    expect(Date.now() - started).toBeLessThan(1000);
    expect(res.status).toBe(200);
    expect(([] as string[]).concat(res.headers['set-cookie']).some((c) => /^ahma_sid=;/.test(c))).toBe(true);
    const [session] = await sql<{ state: string }>('SELECT state FROM session WHERE user_id = $1', [ALEX.userId]);
    expect(session.state).toBe('ended');
    const after = await browser.get('/api/appliances');
    expect(after.status).toBe(401);
  });

  it('API-03-02 a copy of the old cookie is refused after logout', async () => {
    const app = buildApp();
    const browser = await new Browser(app).init();
    const login = await browser.login(ALEX.email, ALEX.password);
    const sid = ([] as string[]).concat(login.headers['set-cookie']).find((c) => c.startsWith('ahma_sid='))!.split(';')[0];
    await browser.post('/api/logout').send({});
    const replay = await (await import('supertest')).default(app).get('/api/tasks').set('Cookie', sid);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('SESSION_EXPIRED');
  });

  it('API-03-03 E.1: an expired session (15 minutes after login) is refused with the session-expired message', async () => {
    const app = buildApp();
    const browser = await loggedIn(app);
    await sql(`UPDATE session SET created_at = now() - interval '16 minutes', expires_at = now() - interval '1 minute'`);
    const res = await browser.get('/api/tasks');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: 'SESSION_EXPIRED', message: MSG.login.sessionExpired });
    const logout = await browser.post('/api/logout').send({});
    expect(logout.status).toBe(401);
    expect(logout.body.code).toBe('SESSION_EXPIRED');
  });

  it('API-03-04 protected calls without a session are refused', async () => {
    const browser = await new Browser(buildApp()).init();
    for (const path of ['/api/session', '/api/appliances', '/api/tasks']) {
      const res = await browser.get(path);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('NOT_AUTHENTICATED');
    }
    expect((await browser.post('/api/diagnoses').send({})).status).toBe(401);
  });

  it('API-03-05 every authentication event is logged with time and result, without passwords', async () => {
    const { authLog } = await import('../../src/applogic/authLog');
    const browser = await new Browser(buildApp()).init();
    await browser.login(ALEX.email, 'Wrong-Password-000');
    await browser.login(ALEX.email, ALEX.password);
    await browser.post('/api/logout').send({});
    const events = authLog.recent.slice(-3);
    expect(events.map((e) => e.event)).toEqual(['LOGIN_FAILURE', 'LOGIN_SUCCESS', 'LOGOUT']);
    for (const e of events) expect(e.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(JSON.stringify(authLog.recent)).not.toContain(ALEX.password);
  });
});
