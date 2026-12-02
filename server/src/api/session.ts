// The shared session check in front of the protected routes. The session id travels only in the
// signed, HTTP-only cookie; the userId always comes from the server-side session.
import type { NextFunction, Request, Response } from 'express';
import { AppController } from '../applogic/AppController';
import { MSG } from '../config/rules';

export const SESSION_COOKIE = 'ahma_sid';

export function readSessionId(req: Request): string {
  const value = req.signedCookies?.[SESSION_COOKIE];
  return typeof value === 'string' ? value : '';
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure, path: '/' });
}

export function requireSession(secure: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sessionId = readSessionId(req);
      const owner = sessionId ? await AppController.getInstance().getSessionOwner(sessionId) : null;
      if (!owner) {
        const hadCookie = sessionId !== '' || req.cookies?.[SESSION_COOKIE] !== undefined;
        clearSessionCookie(res, secure);
        res.status(401).json({
          ok: false,
          code: hadCookie ? 'SESSION_EXPIRED' : 'NOT_AUTHENTICATED',
          message: MSG.login.sessionExpired,
          fieldErrors: {},
        });
        return;
      }
      res.locals.owner = owner;
      next();
    } catch (error) {
      next(error);
    }
  };
}
