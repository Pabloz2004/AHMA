// The REST routes: transport only. Each route maps to one AppController operation and holds no
// business rule. The userId always comes from the session, never from the request body.
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { AppController } from '../applogic/AppController';
import { runInRequestContext, type ErrorCode } from '../applogic/requestContext';
import type { AppConfig } from '../config/config';
import { MSG, RULES } from '../config/rules';
import type { SessionOwner, UploadedFile } from '../types';
import { limiter } from './security';
import { SESSION_COOKIE, clearSessionCookie, readSessionId, requireSession } from './session';

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  EMAIL_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_LOCKED: 423,
  SESSION_EXPIRED: 401,
  NOT_FOUND: 404,
  AI_UNAVAILABLE: 503,
  NO_DIAGNOSIS: 422,
  SERVER_ERROR: 500,
};

// Files stay in memory until the Command has validated them. Transport limit: twice the business limit.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * Math.max(RULES.photo.maxBytes, RULES.attachment.maxBytes), files: 1, fields: 20 },
});

function toUploadedFile(file: Express.Multer.File | undefined): UploadedFile | null {
  return file ? { buffer: file.buffer, originalName: file.originalname, mimeType: file.mimetype, size: file.size } : null;
}

function failure(res: Response, app: AppController): void {
  const code = app.getErrorCode() ?? 'SERVER_ERROR';
  res.status(STATUS[code]).json({ ok: false, code, message: app.getErrorMessage(), fieldErrors: app.getFieldErrors() });
}

/** Runs a route handler in its own request context, so AppController's getters see only this request. */
function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction): Promise<void> =>
    runInRequestContext(() => fn(req, res)).catch(next);
}

const owner = (res: Response): SessionOwner => res.locals.owner as SessionOwner;
const timeZone = (req: Request): string | undefined => req.get('x-time-zone') ?? undefined;

export function createRoutes(config: AppConfig): Router {
  const router = Router();
  const app = () => AppController.getInstance();
  const session = requireSession(config.secureCookies);
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: config.secureCookies,
    signed: true,
    path: '/',
    maxAge: config.sessionMinutes * 60_000,
  };

  // AHMA-01 Register Personal Account
  router.post('/register', limiter(config.rateLimit.windowMinutes, config.rateLimit.registerMax), handle(async (req, res) => {
    if (await app().register(req.body ?? {})) res.status(201).json({ ok: true });
    else failure(res, app());
  }));

  // AHMA-02 Log In
  router.post('/login', limiter(config.rateLimit.windowMinutes, config.rateLimit.loginMax), handle(async (req, res) => {
    const body = req.body ?? {};
    if (await app().login(body.email, body.password)) {
      res.cookie(SESSION_COOKIE, app().getSessionId(), cookieOptions);
      res.json({ ok: true });
    } else failure(res, app());
  }));

  // AHMA-03 Log Out (the cookie is cleared in every case)
  router.post('/logout', handle(async (req, res) => {
    const ok = await app().logout(readSessionId(req));
    if (ok || app().getErrorCode() === 'SESSION_EXPIRED') clearSessionCookie(res, config.secureCookies);
    if (ok) res.json({ ok: true });
    else failure(res, app());
  }));

  // The homeowner of the current session (used by every protected screen).
  router.get('/session', session, (_req, res) => {
    const { fullName, email } = owner(res);
    res.json({ ok: true, homeowner: { fullName, email }, aiMode: config.aiMode });
  });

  // AHMA-04 Add Appliance (multipart form: fields and an optional "photo" file)
  router.get('/appliances', session, handle(async (_req, res) => {
    res.json({ ok: true, appliances: await app().getAppliances(owner(res).userId) });
  }));
  router.post('/appliances', session, upload.single('photo'), handle(async (req, res) => {
    const details = { ...(req.body ?? {}), image: toUploadedFile(req.file), timeZone: timeZone(req) };
    if (await app().addAppliance(owner(res).userId, details)) {
      res.status(201).json({ ok: true, applianceId: app().getCreatedId() });
    } else failure(res, app());
  }));

  // AHMA-05 Diagnose Appliance Malfunction
  router.post('/diagnoses', session, handle(async (req, res) => {
    const body = req.body ?? {};
    if (await app().diagnose(owner(res).userId, { applianceId: body.applianceId, symptom: body.symptom })) {
      res.status(201).json({
        ok: true,
        probableCause: app().getProbableCause(),
        recommendedStep: app().getRecommendedStep(),
        safetyCritical: app().getSafetyCritical(),
        demoAnswer: config.aiMode === 'stub',
      });
    } else failure(res, app());
  }));

  // AHMA-06 Create Maintenance Schedule
  router.get('/tasks', session, handle(async (_req, res) => {
    res.json({ ok: true, tasks: await app().getTasks(owner(res).userId) });
  }));
  router.post('/tasks', session, handle(async (req, res) => {
    const details = { ...(req.body ?? {}), timeZone: timeZone(req) };
    if (await app().createSchedule(owner(res).userId, details)) {
      res.status(201).json({ ok: true, taskId: app().getCreatedId(), nextDueDate: app().getNextDueDate() });
    } else failure(res, app());
  }));

  // AHMA-07 Record Completed Service (multipart form: fields and an optional "attachment" file)
  router.post('/services', session, upload.single('attachment'), handle(async (req, res) => {
    const details = { ...(req.body ?? {}), attachment: toUploadedFile(req.file), timeZone: timeZone(req) };
    if (await app().recordService(owner(res).userId, details)) {
      res.status(201).json({ ok: true, serviceId: app().getCreatedId(), nextDueDate: app().getNextDueDate() });
    } else failure(res, app());
  }));

  // Stored photos and attachments: only for their owner, never from a public folder.
  router.get('/files/:kind/:name', session, handle(async (req, res) => {
    const file = await app().getFile(owner(res).userId, `/api/files/${req.params.kind}/${req.params.name}`);
    if (!file) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: MSG.app.notFound, fieldErrors: {} });
      return;
    }
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(file.data);
  }));

  return router;
}
