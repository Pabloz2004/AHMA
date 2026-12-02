import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config, repoRoot } from '../../src/config/config';
import { MSG } from '../../src/config/rules';
import { DBController } from '../../src/datastore/database/DBController';
import { ALEX, SAM, buildApp, loggedIn, resetTestDatabase } from '../helpers/apiClient';
import { sql } from '../helpers/db';
import { makeCorruptJpeg, makeJpeg, makePdf } from '../helpers/images';

beforeEach(resetTestDatabase);
afterAll(() => DBController.shutdown());

describe('API AHMA-04 Add Appliance', () => {
  it('API-04-01 saves an appliance with a photo kept in private storage under a random name', async () => {
    const app = buildApp();
    const alex = await loggedIn(app);
    const started = Date.now();
    const res = await alex.post('/api/appliances')
      .field('name', 'Basement dehumidifier').field('type', 'Dehumidifier').field('brand', 'Frigidaire')
      .field('model', 'FFAD5033W1').field('dateAcquired', '2024-05-01').field('warrantyMonths', '24')
      .attach('photo', makeJpeg(1024, 768), { filename: 'rating-plate.jpg', contentType: 'image/jpeg' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.status).toBe(201);
    const [row] = await sql<{ user_id: string; photo_url: string; date_acquired: string; status: string; warranty_months: number }>(
      'SELECT user_id, photo_url, date_acquired::text, status, warranty_months FROM appliance WHERE appliance_id = $1', [res.body.applianceId]);
    expect(row).toMatchObject({ user_id: ALEX.userId, date_acquired: '2024-05-01', status: 'Active', warranty_months: 24 });
    expect(row.photo_url).toMatch(/^\/api\/files\/images\/[a-f0-9]{32}\.jpg$/);
    expect(row.photo_url).not.toContain('rating-plate');
    // The file is outside the client's public folder and outside the database.
    const folder = path.join(config.uploadDir, 'images', ALEX.userId);
    expect(readdirSync(folder)).toHaveLength(1);
    expect(config.uploadDir.startsWith(path.join(repoRoot, 'client'))).toBe(false);
    // The owner can download it; another homeowner gets "not found".
    const own = await alex.get(row.photo_url);
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('image/jpeg');
    expect(own.headers['content-disposition']).toBe('attachment');
    const sam = await loggedIn(app, SAM);
    const other = await sam.get(row.photo_url);
    expect(other.status).toBe(404);
    expect(other.body.message).toBe(MSG.app.notFound);
  });

  it('API-04-02 A.2/A.3: adds an appliance by name only', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/appliances').field('name', 'Garage freezer');
    expect(res.status).toBe(201);
    const list = await alex.get('/api/appliances');
    expect(list.body.appliances.map((a: { name: string }) => a.name)).toContain('Garage freezer');
  });

  it('API-04-03 E.1: a corrupt image is refused and nothing is stored', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/appliances').field('name', 'Dryer')
      .attach('photo', makeCorruptJpeg(), { filename: 'plate.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.fieldErrors.image).toBe(MSG.appliance.imageInvalid);
    expect(await sql("SELECT 1 FROM appliance WHERE name = 'Dryer'")).toHaveLength(0);
    expect(existsSync(path.join(config.uploadDir, 'images', ALEX.userId))).toBe(false);
  });

  it('API-04-04 E.1: an image over 10 MB or not an image is refused', async () => {
    const alex = await loggedIn(buildApp());
    const big = Buffer.concat([makeJpeg(800, 600), Buffer.alloc(10 * 1024 * 1024 + 10)]);
    const tooBig = await alex.post('/api/appliances').field('name', 'Dryer').attach('photo', big, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(tooBig.status).toBe(400);
    const pdf = await alex.post('/api/appliances').field('name', 'Dryer').attach('photo', makePdf(), { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(pdf.status).toBe(400);
    const huge = Buffer.alloc(21 * 1024 * 1024);
    const transport = await alex.post('/api/appliances').field('name', 'Dryer').attach('photo', huge, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(transport.status).toBe(413);
  });

  it('API-04-05 field rules: name required, warranty 0-600, date not in the future', async () => {
    const alex = await loggedIn(buildApp());
    const res = await alex.post('/api/appliances').field('name', '').field('warrantyMonths', '601').field('dateAcquired', '2999-01-01');
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['dateAcquired', 'name', 'warrantyMonths']);
  });

  it("API-04-06 the list holds only the homeowner's own appliances; a userId in the body is ignored", async () => {
    const app = buildApp();
    const sam = await loggedIn(app, SAM);
    const res = await sam.post('/api/appliances').field('name', 'Sam boiler').field('userId', ALEX.userId);
    expect(res.status).toBe(201);
    const [row] = await sql<{ user_id: string }>("SELECT user_id FROM appliance WHERE name = 'Sam boiler'");
    expect(row.user_id).toBe(SAM.userId);
    const list = await sam.get('/api/appliances');
    expect(list.body.appliances.map((a: { name: string }) => a.name).sort()).toEqual(['Garage water heater', 'Sam boiler']);
  });
});
