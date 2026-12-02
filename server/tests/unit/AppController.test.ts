import { describe, expect, it } from 'vitest';
import { AIServiceClient } from '../../src/applogic/AIServiceClient';
import { AppController } from '../../src/applogic/AppController';
import { createPasswordHash } from '../../src/applogic/passwordHasher';
import { runInRequestContext } from '../../src/applogic/requestContext';
import { APPLIANCE_A, APPLIANCE_B, FakeRepository, TASK_A, TASK_B, USER_A, USER_B } from '../helpers/fakeRepository';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Answers each symptom with its own cause after a delay, so two requests overlap. */
class SlowAIClient extends AIServiceClient {
  override async requestDiagnosis(applianceModel: string, symptom: string): Promise<string> {
    await sleep(symptom.includes('first') ? 120 : 20);
    return JSON.stringify({ probableCause: `Cause for ${symptom}`, recommendedStep: `Step for ${symptom}`, safetyCritical: false });
  }
}

describe('AppController (Facade, Singleton)', () => {
  it('UT-00-01 getInstance always returns the same single instance', () => {
    expect(AppController.getInstance()).toBe(AppController.getInstance());
  });

  it('UT-00-02 the getters return the result of the current request only (two homeowners at the same time)', async () => {
    const repo = new FakeRepository();
    const app = AppController.resetForTesting(repo, new SlowAIClient());
    repo.tasks.find((t) => t.taskId === TASK_B)!.nextDueDate = '2027-05-20';

    const homeownerA = runInRequestContext(async () => {
      const ok = await app.diagnose(USER_A, { applianceId: APPLIANCE_A, symptom: 'first symptom' });
      await sleep(30);
      return { ok, cause: app.getProbableCause(), step: app.getRecommendedStep(), error: app.getErrorMessage() };
    });
    const homeownerB = runInRequestContext(async () => {
      const ok = await app.diagnose(USER_B, { applianceId: APPLIANCE_B, symptom: 'second symptom' });
      return { ok, cause: app.getProbableCause(), step: app.getRecommendedStep(), error: app.getErrorMessage() };
    });
    const homeownerC = runInRequestContext(async () => {
      // A failing request in between must not leak its error message to the others.
      const ok = await app.diagnose(USER_B, { applianceId: APPLIANCE_A, symptom: 'not my appliance' });
      return { ok, cause: app.getProbableCause(), error: app.getErrorMessage() };
    });
    const homeownerD = runInRequestContext(async () => {
      await sleep(10);
      const ok = await app.recordService(USER_B, { taskId: TASK_B, completionDate: '2026-11-01', performedBy: 'Self' });
      await sleep(150);
      return { ok, next: app.getNextDueDate(), cause: app.getProbableCause() };
    });
    const homeownerE = runInRequestContext(async () => {
      const ok = await app.recordService(USER_A, { taskId: TASK_A, completionDate: '2026-11-04', performedBy: 'Self' });
      await sleep(60);
      return { ok, next: app.getNextDueDate() };
    });

    const [a, b, c, d, e] = await Promise.all([homeownerA, homeownerB, homeownerC, homeownerD, homeownerE]);
    expect(a).toEqual({ ok: true, cause: 'Cause for first symptom', step: 'Step for first symptom', error: '' });
    expect(b).toEqual({ ok: true, cause: 'Cause for second symptom', step: 'Step for second symptom', error: '' });
    expect(c.ok).toBe(false);
    expect(c.cause).toBe('');
    expect(c.error).not.toBe('');
    expect(d).toEqual({ ok: true, next: '2027-11-01', cause: '' });
    expect(e).toEqual({ ok: true, next: '2027-02-02' });
  });

  it('UT-00-03 two logins at the same time each read their own session id', async () => {
    const repo = new FakeRepository();
    repo.addHomeowner({ userId: USER_A, email: 'a@example.com', passwordHash: await createPasswordHash('Maple-Kitchen-2026!') });
    repo.addHomeowner({ userId: USER_B, email: 'b@example.com', passwordHash: await createPasswordHash('Harbor-Lantern-7319') });
    const app = AppController.resetForTesting(repo, new SlowAIClient());
    const loginAs = (email: string, password: string) =>
      runInRequestContext(async () => {
        const ok = await app.login(email, password);
        await sleep(20);
        return { ok, sessionId: app.getSessionId(), error: app.getErrorMessage() };
      });
    const [a, b, wrong] = await Promise.all([
      loginAs('a@example.com', 'Maple-Kitchen-2026!'),
      loginAs('b@example.com', 'Harbor-Lantern-7319'),
      loginAs('b@example.com', 'Wrong-password-0000'),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(a.sessionId).not.toBe(b.sessionId);
    expect(repo.sessions.find((s) => s.sessionId === a.sessionId)!.userId).toBe(USER_A);
    expect(repo.sessions.find((s) => s.sessionId === b.sessionId)!.userId).toBe(USER_B);
    expect(wrong).toEqual({ ok: false, sessionId: '', error: 'Invalid email or password.' });
  });

  it('UT-00-04 getAppliances and getTasks return only the homeowner\'s own items', async () => {
    const app = AppController.resetForTesting(new FakeRepository(), new SlowAIClient());
    const appliances = await app.getAppliances(USER_B);
    expect(appliances.map((a) => a.applianceId)).toEqual([APPLIANCE_B]);
    const tasks = await app.getTasks(USER_B);
    expect(tasks.map((t) => t.taskId)).toEqual([TASK_B]);
  });
});
