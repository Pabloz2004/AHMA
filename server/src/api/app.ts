// Builds the Express application: the REST API under /api and, when it has been built, the web client.
import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { config as defaultConfig, type AppConfig } from '../config/config';
import { MSG } from '../config/rules';
import { createRoutes } from './routes';
import { issueCsrfToken, requireCsrfToken, securityHeaders } from './security';

export function createApp(overrides: Partial<AppConfig> = {}): express.Express {
  const config: AppConfig = { ...defaultConfig, ...overrides };
  if (!config.cookieSecret || config.cookieSecret.length < 16) {
    throw new Error('COOKIE_SECRET is missing or too short. Run npm run setup or set it in .env.');
  }
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(securityHeaders);

  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '100kb' }));
  api.use(express.urlencoded({ extended: false, limit: '100kb' }));
  api.use(cookieParser(config.cookieSecret));
  api.use(issueCsrfToken(config.secureCookies));
  api.use(requireCsrfToken);
  api.use(createRoutes(config));
  api.use((_req, res) => {
    res.status(404).json({ ok: false, code: 'NOT_FOUND', message: MSG.app.notFound, fieldErrors: {} });
  });
  app.use('/api', api);

  // The built web client (npm run build). Unknown paths get index.html (client-side routing).
  if (existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  // Never send a stack trace, an SQL error or a file path to the client.
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof multer.MulterError || (error as { type?: string }).type === 'entity.too.large') {
      const message = req.path.startsWith('/api/services') ? MSG.service.attachmentInvalid : MSG.appliance.imageInvalid;
      res.status(413).json({ ok: false, code: 'INVALID_INPUT', message, fieldErrors: {} });
      return;
    }
    if ((error as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: MSG.app.unreadableRequest, fieldErrors: {} });
      return;
    }
    if (!config.isTest) console.error('[error]', (error as Error)?.message ?? error);
    res.status(500).json({ ok: false, code: 'SERVER_ERROR', message: MSG.app.serverError, fieldErrors: {} });
  });
  return app;
}
