// Helpers for the API tests: a fresh test database, a fake AI service and a browser-like client.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import type { Express } from 'express';
import { resetDatabase } from '../../db/reset';
import { createApp } from '../../src/api/app';
import { AIServiceClient } from '../../src/applogic/AIServiceClient';
import { AppController } from '../../src/applogic/AppController';
import { config, type AppConfig } from '../../src/config/config';
import { RepositoryInterface } from '../../src/datastore/repos-interface/RepositoryInterface';

export const ALEX = { email: 'alex.sample@example.com', password: 'Maple-Kitchen-2026!', userId: '11111111-1111-4111-8111-111111111111' };
export const SAM = { email: 'sam.example@example.com', password: 'Harbor-Lantern-7319', userId: '22222222-2222-4222-8222-222222222222' };
export const HVAC = 'a1111111-0000-4000-8000-000000000001';
export const FRIDGE = 'a1111111-0000-4000-8000-000000000002';
export const WASHER = 'a1111111-0000-4000-8000-000000000003';
export const SAM_HEATER = 'a2222222-0000-4000-8000-000000000001';
export const HVAC_FILTER_TASK = 'b1111111-0000-4000-8000-000000000001';
export const SAM_TASK = 'b2222222-0000-4000-8000-000000000001';

export async function resetTestDatabase(): Promise<void> {
  await resetDatabase(config.databaseUrl, config.uploadDir);
}

/** A fake of the Python AI service: answers from a function, optionally after a delay. */
export async function startFakeAI(
  answer: (body: { applianceModel: string; symptom: string }) => { status?: number; body: unknown; delayMs?: number },
): Promise<{ url: string; requests: Array<{ applianceModel: string; symptom: string }>; close: () => Promise<void> }> {
  const requests: Array<{ applianceModel: string; symptom: string }> = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      requests.push(body);
      const reply = answer(body);
      setTimeout(() => {
        res.writeHead(reply.status ?? 200, { 'Content-Type': 'application/json' });
        res.end(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body));
      }, reply.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    requests,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

export function buildApp(aiUrl = 'http://127.0.0.1:9', overrides: Partial<AppConfig> = {}, aiTimeoutMs = 10_000): Express {
  AppController.resetForTesting(new RepositoryInterface(), new AIServiceClient(aiUrl, aiTimeoutMs));
  return createApp({ rateLimit: { windowMinutes: 15, registerMax: 1000, loginMax: 1000 }, ...overrides });
}

/** A client that keeps cookies like a browser and sends the CSRF token header. */
export class Browser {
  readonly agent: ReturnType<typeof request.agent>;
  csrf = '';
  constructor(app: Express) {
    this.agent = request.agent(app);
  }
  async init(): Promise<this> {
    const res = await this.agent.get('/api/session');
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const csrf = cookies.find((c) => c.startsWith('ahma_csrf='));
    this.csrf = csrf ? csrf.split(';')[0].split('=')[1] : '';
    return this;
  }
  post(path: string) {
    return this.agent.post(path).set('X-CSRF-Token', this.csrf).set('X-Time-Zone', 'America/New_York');
  }
  get(path: string) {
    return this.agent.get(path);
  }
  async login(email: string, password: string) {
    return this.post('/api/login').send({ email, password });
  }
}

export async function loggedIn(app: Express, who = ALEX): Promise<Browser> {
  const browser = await new Browser(app).init();
  const res = await browser.login(who.email, who.password);
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return browser;
}

export function todayInNewYork(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
