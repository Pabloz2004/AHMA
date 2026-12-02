// Sends requests to the REST API. Adds the CSRF token and the homeowner's time zone, and turns
// network failures into a ServerUnreachableError so screens can offer Retry.

export class ServerUnreachableError extends Error {
  constructor() {
    super('server unreachable');
    this.name = 'ServerUnreachableError';
  }
}

export interface ApiResponse {
  status: number;
  body: Record<string, any>;
}

type UnauthorizedListener = (code: string) => void;
let unauthorizedListener: UnauthorizedListener | null = null;

/** The app registers one listener: a refused session sends the homeowner to the login screen. */
export function onUnauthorized(listener: UnauthorizedListener | null): void {
  unauthorizedListener = listener;
}

function csrfToken(): string {
  const match = document.cookie.split('; ').find((c) => c.startsWith('ahma_csrf='));
  return match ? decodeURIComponent(match.split('=')[1]) : '';
}

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

async function ensureCsrfToken(): Promise<void> {
  if (!csrfToken()) await send('GET', '/api/session', undefined, false);
}

async function send(method: string, path: string, body?: BodyInit | object, notify = true): Promise<ApiResponse> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Time-Zone': timeZone() };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken();
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ServerUnreachableError();
  }
  // A proxy answers 502/503/504 when the API server is down.
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    if (response.status >= 500 || response.status === 0) throw new ServerUnreachableError();
    return { status: response.status, body: {} };
  }
  const json = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (response.status === 401 && notify && path !== '/api/login' && path !== '/api/logout') {
    unauthorizedListener?.(String(json.code ?? 'NOT_AUTHENTICATED'));
  }
  return { status: response.status, body: json };
}

export async function get(path: string, notify = true): Promise<ApiResponse> {
  return send('GET', path, undefined, notify);
}

export async function post(path: string, body: BodyInit | object): Promise<ApiResponse> {
  await ensureCsrfToken();
  let result = await send('POST', path, body);
  // A missing or stale CSRF cookie: fetch a fresh one and try once more.
  if (result.status === 403 && result.body.code === 'CSRF_FAILED') {
    await send('GET', '/api/session', undefined, false);
    result = await send('POST', path, body);
  }
  return result;
}
