import { describe, expect, it } from 'vitest';
import { AIServiceClient, AIServiceUnavailableError } from '../../src/applogic/AIServiceClient';
import { DiagnoseCommand } from '../../src/applogic/DiagnoseCommand';
import { MSG } from '../../src/config/rules';
import { APPLIANCE_A, APPLIANCE_A_NO_MODEL, APPLIANCE_B, FakeRepository, USER_A } from '../helpers/fakeRepository';

/** A fake AI client: records what it was sent and answers with a fixed reply. */
class FakeAIClient extends AIServiceClient {
  sent: Array<{ applianceModel: string; symptom: string }> = [];
  constructor(private readonly reply: string | Error) {
    super('http://127.0.0.1:1', 100);
  }
  override async requestDiagnosis(applianceModel: string, symptom: string): Promise<string> {
    this.sent.push({ applianceModel, symptom });
    if (this.reply instanceof Error) throw this.reply;
    return this.reply;
  }
}

const normal = JSON.stringify({ probableCause: 'A clogged air filter.', recommendedStep: 'Replace the air filter.', safetyCritical: false });

async function run(details: Record<string, unknown>, reply: string | Error = normal, repo = new FakeRepository()) {
  const ai = new FakeAIClient(reply);
  const command = new DiagnoseCommand(USER_A, details, repo, ai);
  const ok = await command.execute();
  return { ok, command, repo, ai };
}

describe('DiagnoseCommand (AHMA-05)', () => {
  it('UT-05-01 sends the model and the symptom, keeps and stores the diagnosis', async () => {
    const { ok, command, repo, ai } = await run({ applianceId: APPLIANCE_A, symptom: 'Weak airflow from the vents' });
    expect(ok).toBe(true);
    expect(ai.sent).toEqual([{ applianceModel: '24ACC636A003', symptom: 'Weak airflow from the vents' }]);
    expect(command.getProbableCause()).toBe('A clogged air filter.');
    expect(command.getRecommendedStep()).toBe('Replace the air filter.');
    expect(repo.diagnoses).toEqual([{ applianceId: APPLIANCE_A, symptom: 'Weak airflow from the vents', probableCause: 'A clogged air filter.', recommendedStep: 'Replace the air filter.', safetyCritical: false }]);
  });

  it('UT-05-02 without a model, sends the type and the name; never personal data', async () => {
    const repo = new FakeRepository();
    repo.addHomeowner({ email: 'alex.sample@example.com', passwordHash: 'x', fullName: 'Alex Sample' });
    const { ai } = await run({ applianceId: APPLIANCE_A_NO_MODEL, symptom: 'It shakes' }, normal, repo);
    expect(ai.sent[0].applianceModel).toBe('Washing machine Washing machine');
    const sent = JSON.stringify(ai.sent);
    expect(sent).not.toContain('Alex');
    expect(sent).not.toContain('example.com');
  });

  it('UT-05-03 E.1: a blank symptom asks for an entry and calls no AI', async () => {
    const { ok, command, ai } = await run({ applianceId: APPLIANCE_A, symptom: '   ' });
    expect(ok).toBe(false);
    expect(command.getFieldErrors().symptom).toBe(MSG.diagnose.symptomRequired);
    expect(ai.sent).toHaveLength(0);
  });

  it('UT-05-04 the symptom is at most 1,000 characters', async () => {
    expect((await run({ applianceId: APPLIANCE_A, symptom: 's'.repeat(1001) })).command.getFieldErrors().symptom).toBe(MSG.diagnose.symptomTooLong);
    expect((await run({ applianceId: APPLIANCE_A, symptom: 's'.repeat(1000) })).ok).toBe(true);
  });

  it('UT-05-05 E.2: the AI service is unavailable or too slow: exact message, nothing stored', async () => {
    const { ok, command, repo } = await run({ applianceId: APPLIANCE_A, symptom: 'No heat' }, new AIServiceUnavailableError());
    expect(ok).toBe(false);
    expect(command.getErrorMessage()).toBe('Diagnosis is unavailable right now. Please try again later.');
    expect(repo.diagnoses).toHaveLength(0);
  });

  it('UT-05-06 E.3: no probable cause: exact message, nothing stored', async () => {
    const reply = JSON.stringify({ probableCause: '', recommendedStep: '', safetyCritical: false });
    const { ok, command, repo } = await run({ applianceId: APPLIANCE_A, symptom: 'Something odd' }, reply);
    expect(ok).toBe(false);
    expect(command.getErrorMessage()).toBe('No diagnosis found. Please contact a qualified technician.');
    expect(repo.diagnoses).toHaveLength(0);
  });

  it('UT-05-07 E.3: a reply that cannot be read is treated as no diagnosis', async () => {
    for (const reply of ['not json', '[]', '{"probableCause": 42}']) {
      const { command, repo } = await run({ applianceId: APPLIANCE_A, symptom: 'Noise' }, reply);
      expect(command.getErrorCode()).toBe('NO_DIAGNOSIS');
      expect(repo.diagnoses).toHaveLength(0);
    }
  });

  it('UT-05-08 A.2: a safety-critical diagnosis adds the qualified-professional recommendation', async () => {
    const reply = JSON.stringify({ probableCause: 'A gas leak.', recommendedStep: 'Leave the house now.', safetyCritical: true });
    const { ok, command, repo } = await run({ applianceId: APPLIANCE_A, symptom: 'Smell of gas' }, reply);
    expect(ok).toBe(true);
    expect(command.getRecommendedStep()).toBe(`Leave the house now. ${MSG.diagnose.professional}`);
    expect(command.getSafetyCritical()).toBe(true);
    expect(repo.diagnoses[0].safetyCritical).toBe(true);
    expect(repo.diagnoses[0].recommendedStep).toContain(MSG.diagnose.professional);
  });

  it("UT-05-09 MC-04: another homeowner's appliance is answered as not found", async () => {
    const { ok, command, ai } = await run({ applianceId: APPLIANCE_B, symptom: 'No hot water' });
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('NOT_FOUND');
    expect(ai.sent).toHaveLength(0);
  });

  it('UT-05-10 a database error while storing shows a server error', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveDiagnosis');
    const { ok, command } = await run({ applianceId: APPLIANCE_A, symptom: 'No heat' }, normal, repo);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('SERVER_ERROR');
    expect(command.getProbableCause()).toBe('');
  });
});
