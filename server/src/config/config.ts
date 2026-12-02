// Application server configuration, read once from the environment (.env at the repository root).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../../..');

dotenv.config({ path: path.join(repoRoot, '.env'), quiet: true });

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const isTest = process.env.NODE_ENV === 'test';

function resolveDir(dir: string): string {
  return path.isAbsolute(dir) ? dir : path.join(repoRoot, dir);
}

export const config = {
  isTest,
  apiPort: num('API_PORT', 3000),
  databaseUrl: (isTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL) ?? '',
  cookieSecret: process.env.COOKIE_SECRET ?? '',
  secureCookies: process.env.SECURE_COOKIES === 'true',
  sessionMinutes: num('SESSION_MINUTES', 15),
  rateLimit: {
    windowMinutes: num('RATE_LIMIT_WINDOW_MINUTES', 15),
    registerMax: num('RATE_LIMIT_REGISTER_MAX', 10),
    loginMax: num('RATE_LIMIT_LOGIN_MAX', 20),
  },
  uploadDir: resolveDir(
    isTest ? process.env.TEST_UPLOAD_DIR ?? 'storage/test-uploads' : process.env.UPLOAD_DIR ?? 'storage/uploads',
  ),
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://127.0.0.1:8001',
  aiMode: process.env.AI_MODE === 'live' ? 'live' : 'stub',
  clientDist: path.join(repoRoot, 'client', 'dist'),
};

export type AppConfig = typeof config;
