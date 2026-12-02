import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MSG } from '../../src/config/rules';
import { DBController } from '../../src/datastore/database/DBController';
import { FRIDGE, HVAC, SAM, SAM_HEATER, WASHER, buildApp, loggedIn, resetTestDatabase, startFakeAI } from '../helpers/apiClient';
import { sql } from '../helpers/db';

let ai: Awaited<ReturnType<typeof startFakeAI>> | null = null;
beforeEach(resetTestDatabase);
afterEach(async () => { await ai?.close(); ai = null; });
afterAll(() => DBController.shutdown());

const answer = (symptom: string) => {
  if (symptom.includes('gas')) return { body: { probableCause: 'Possible gas leak.', recommendedStep: 'Leave the house and call the gas company.', safetyCritical: true } };
  if (symptom.includes('nothing')) return { body: { probableCause: '', recommendedStep: '', safetyCritical: false } };
  if (symptom.includes('slow')) return { body: { probableCause: 'late', recommendedStep: 'late', safetyCritical: false }, delayMs: 1500 };
  if (symptom.includes('broken service')) return { status: 503, body: { error: 'down' } };
  return { body: { probableCause: `Cause: ${symptom}`, recommendedStep: 'Clean the filter.', safetyCritical: false } };
};

describe('API AHMA-05 Diagnose', () => {
  it('API-05-01 returns and stores the diagnosis, sending only the model and the symptom', async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url));
    const res = await alex.post('/api/diagnoses').send({ applianceId: FRIDGE, symptom: 'Not cooling, freezer frosted' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, probableCause: 'Cause: Not cooling, freezer frosted', recommendedStep: 'Clean the filter.', safetyCritical: false });
    expect(ai.requests).toEqual([{ applianceModel: 'RF28R7351SR', symptom: 'Not cooling, freezer frosted' }]);
    const rows = await sql<{ appliance_id: string; symptom: string; safety_critical: boolean; created_at: Date }>('SELECT appliance_id, symptom, safety_critical, created_at FROM ai_diagnosis');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ appliance_id: FRIDGE, symptom: 'Not cooling, freezer frosted', safety_critical: false });
  });

  it('API-05-02 an appliance without a model sends its type and name', async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url));
    await alex.post('/api/diagnoses').send({ applianceId: WASHER, symptom: 'Shakes a lot' });
    expect(ai.requests[0].applianceModel).toBe('Washing machine Washing machine');
  });

  it('API-05-03 A.2: a safety-critical diagnosis recommends a qualified professional', async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url));
    const res = await alex.post('/api/diagnoses').send({ applianceId: HVAC, symptom: 'I smell gas near the furnace' });
    expect(res.status).toBe(201);
    expect(res.body.safetyCritical).toBe(true);
    expect(res.body.recommendedStep).toContain(MSG.diagnose.professional);
  });

  it('API-05-04 E.2: the AI service is down or too slow: exact message, nothing stored', async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url, {}, 500));
    for (const symptom of ['slow answer', 'broken service']) {
      const res = await alex.post('/api/diagnoses').send({ applianceId: HVAC, symptom });
      expect(res.status).toBe(503);
      expect(res.body.message).toBe('Diagnosis is unavailable right now. Please try again later.');
    }
    const down = await loggedIn(buildApp('http://127.0.0.1:9'));
    expect((await down.post('/api/diagnoses').send({ applianceId: HVAC, symptom: 'No heat' })).status).toBe(503);
    expect(await sql('SELECT 1 FROM ai_diagnosis')).toHaveLength(0);
  });

  it('API-05-05 E.3: no probable cause: exact message, nothing stored', async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url));
    const res = await alex.post('/api/diagnoses').send({ applianceId: HVAC, symptom: 'nothing matches this' });
    expect(res.status).toBe(422);
    expect(res.body.message).toBe('No diagnosis found. Please contact a qualified technician.');
    expect(await sql('SELECT 1 FROM ai_diagnosis')).toHaveLength(0);
  });

  it("API-05-06 E.1 and MC-04: a blank symptom, and another homeowner's appliance", async () => {
    ai = await startFakeAI(({ symptom }) => answer(symptom));
    const alex = await loggedIn(buildApp(ai.url));
    const blank = await alex.post('/api/diagnoses').send({ applianceId: HVAC, symptom: ' ' });
    expect(blank.status).toBe(400);
    expect(blank.body.fieldErrors.symptom).toBe(MSG.diagnose.symptomRequired);
    const other = await alex.post('/api/diagnoses').send({ applianceId: SAM_HEATER, symptom: 'No hot water' });
    expect(other.status).toBe(404);
    expect(ai.requests).toHaveLength(0);
  });

  it('API-05-07 two homeowners diagnosing at the same time each get their own result', async () => {
    ai = await startFakeAI(({ symptom }) => ({ ...answer(symptom), delayMs: symptom.startsWith('A') ? 400 : 50 }));
    const app = buildApp(ai.url);
    const alex = await loggedIn(app);
    const sam = await loggedIn(app, SAM);
    const [a, s, bad] = await Promise.all([
      alex.post('/api/diagnoses').send({ applianceId: HVAC, symptom: 'A weak airflow' }),
      sam.post('/api/diagnoses').send({ applianceId: SAM_HEATER, symptom: 'S no hot water' }),
      sam.post('/api/diagnoses').send({ applianceId: HVAC, symptom: 'S trying alex appliance' }),
    ]);
    expect(a.body.probableCause).toBe('Cause: A weak airflow');
    expect(s.body.probableCause).toBe('Cause: S no hot water');
    expect(bad.status).toBe(404);
    expect(bad.body.probableCause).toBeUndefined();
    expect(a.body.message).toBeUndefined();
  });
});
