// Transport-level security: response headers, CSRF protection (double-submit token + Origin check)
// and rate limiting of registration and login.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { MSG } from '../config/rules';

export const CSRF_COOKIE = 'ahma_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  next();
}

/** Gives every browser a random CSRF token cookie that the client copies into a header. */
export function issueCsrfToken(secure: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (typeof req.cookies?.[CSRF_COOKIE] !== 'string' || req.cookies[CSRF_COOKIE].length !== 43) {
      const token = randomBytes(32).toString('base64url');
      req.cookies[CSRF_COOKIE] = token;
      res.cookie(CSRF_COOKIE, token, { httpOnly: false, sameSite: 'strict', secure, path: '/' });
    }
    next();
  };
}

/** Refuses state-changing requests whose token header does not match the cookie, or that come from another site. */
export function requireCsrfToken(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  const host = req.get('host');
  const originOk = !origin || (host !== undefined && originHost(origin) === host);
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get(CSRF_HEADER);
  const tokenOk =
    typeof cookie === 'string' && typeof header === 'string' && cookie.length === header.length &&
    timingSafeEqual(Buffer.from(cookie), Buffer.from(header));
  if (originOk && tokenOk) return next();
  res.status(403).json({ ok: false, code: 'CSRF_FAILED', message: MSG.app.csrfFailed, fieldErrors: {} });
}

/** The host of an Origin header, or null when it is not a URL (for example "null"). */
function originHost(origin: string): string | null {
  try {
    return new URL(origin).host || null;
  } catch {
    return null;
  }
}

export function limiter(windowMinutes: number, max: number) {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ ok: false, code: 'RATE_LIMITED', message: MSG.app.rateLimited, fieldErrors: {} });
    },
  });
}
