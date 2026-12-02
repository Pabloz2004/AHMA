import { describe, expect, it } from 'vitest';
import { addDays, todayIn } from '../../src/applogic/dates';
import { RecordServiceCommand } from '../../src/applogic/RecordServiceCommand';
import { MSG } from '../../src/config/rules';
import { APPLIANCE_A, APPLIANCE_B, FakeRepository, TASK_A, TASK_B, USER_A } from '../helpers/fakeRepository';
import { makeJpeg, makePdf, makePng } from '../helpers/images';

const file = (buffer: Buffer, originalName = 'receipt.pdf', mimeType = 'application/pdf') => ({ buffer, originalName, mimeType, size: buffer.length });
const base = { taskId: TASK_A, completionDate: '2026-11-04', performedBy: 'Self', timeZone: 'America/New_York' };

async function run(details: Record<string, unknown>, repo = new FakeRepository()) {
  const command = new RecordServiceCommand(USER_A, details, repo);
  const ok = await command.execute();
  return { ok, command, repo };
}

describe('RecordServiceCommand (AHMA-07)', () => {
  it('UT-07-01 the HVAC filter example: 11/04/2026 + 90 days is next due on 02/02/2027', async () => {
    const { ok, command, repo } = await run(base);
    expect(ok).toBe(true);
    expect(command.getNextDueDate()).toBe('2027-02-02');
    expect(repo.tasks.find((t) => t.taskId === TASK_A)!.nextDueDate).toBe('2027-02-02');
    expect(repo.services[0]).toMatchObject({ taskId: TASK_A, applianceId: APPLIANCE_A, completionDate: '2026-11-04', performedBy: 'Self', providerName: null, cost: null, notes: null, attachmentUrl: null });
  });

  it('UT-07-02 computeNextDueDate handles leap years and month ends', () => {
    const command = new RecordServiceCommand(USER_A, {}, new FakeRepository()) as unknown as { computeNextDueDate(d: string, f: number): string };
    expect(command.computeNextDueDate('2027-12-31', 60)).toBe('2028-02-29');
    expect(command.computeNextDueDate('2026-01-31', 1)).toBe('2026-02-01');
    expect(command.computeNextDueDate('2026-11-04', 90)).toBe('2027-02-02');
  });

  it('UT-07-03 A.1: a service provider with name, cost, notes and a PDF receipt', async () => {
    const { ok, repo } = await run({ ...base, performedBy: 'Service Provider', providerName: 'Cool Air Services', cost: '149.5', notes: 'Replaced filter and checked refrigerant.', attachment: file(makePdf()) });
    expect(ok).toBe(true);
    const saved = repo.services[0];
    expect(saved).toMatchObject({ performedBy: 'Service Provider', providerName: 'Cool Air Services', cost: '149.50', notes: 'Replaced filter and checked refrigerant.' });
    expect(saved.attachmentUrl).toMatch(/^\/api\/files\/attachments\/.+\.pdf$/);
  });

  it('UT-07-04 a. E.1: the completion date is required, valid and not in the future', async () => {
    const tomorrow = addDays(todayIn('America/New_York'), 1);
    for (const bad of ['', '2026-13-01', '2026-02-29', tomorrow, '11/04/2026']) {
      const { ok, command } = await run({ ...base, completionDate: bad });
      expect(ok).toBe(false);
      expect(command.getFieldErrors().completionDate).toBe(MSG.service.dateInvalid);
    }
    expect((await run({ ...base, completionDate: todayIn('America/New_York') })).ok).toBe(true);
  });

  it('UT-07-05 b. E.2: the cost, if entered, is from $0.00 to $99,999.99', async () => {
    for (const bad of ['-1', '100000', '99999.999', '1.234', 'ten']) {
      expect((await run({ ...base, cost: bad })).command.getFieldErrors().cost).toBe(MSG.service.costInvalid);
    }
    expect((await run({ ...base, cost: '0' })).repo.services[0].cost).toBe('0.00');
    expect((await run({ ...base, cost: '99999.99' })).repo.services[0].cost).toBe('99999.99');
    expect((await run({ ...base, cost: '$1,250.00' })).repo.services[0].cost).toBe('1250.00');
  });

  it('UT-07-06 c. E.2: the provider name is 1 to 70 characters when Service Provider is selected', async () => {
    expect((await run({ ...base, performedBy: 'Service Provider', providerName: '' })).command.getFieldErrors().providerName).toBe(MSG.service.providerInvalid);
    expect((await run({ ...base, performedBy: 'Service Provider', providerName: 'p'.repeat(71) })).ok).toBe(false);
    // A provider name typed before switching back to Self is ignored.
    expect((await run({ ...base, performedBy: 'Self', providerName: 'Ignored' })).repo.services[0].providerName).toBeNull();
    expect((await run({ ...base, performedBy: 'Neighbor' })).command.getFieldErrors().performedBy).toBe(MSG.service.performedByInvalid);
  });

  it('UT-07-07 d. E.2: the notes are at most 500 characters and kept as plain text', async () => {
    expect((await run({ ...base, notes: 'n'.repeat(501) })).command.getFieldErrors().notes).toBe(MSG.service.notesInvalid);
    const html = '<script>alert(1)</script>';
    expect((await run({ ...base, notes: html })).repo.services[0].notes).toBe(html);
  });

  it('UT-07-08 e. E.2: the attachment is a JPEG, PNG or PDF of at most 10 MB, checked by content', async () => {
    expect((await run({ ...base, attachment: file(Buffer.from('MZ fake program'), 'receipt.pdf') })).command.getFieldErrors().attachment).toBe(MSG.service.attachmentInvalid);
    const big = Buffer.concat([makePdf(), Buffer.alloc(10 * 1024 * 1024)]);
    expect((await run({ ...base, attachment: file(big) })).ok).toBe(false);
    expect((await run({ ...base, attachment: file(makeJpeg(700, 500), 'r.jpg', 'image/jpeg') })).ok).toBe(true);
    expect((await run({ ...base, attachment: file(makePng(700, 500), 'r.png', 'image/png') })).ok).toBe(true);
  });

  it('UT-07-09 A.2: a repair of an appliance has no next due date and updates no task', async () => {
    const { ok, command, repo } = await run({ applianceId: APPLIANCE_A, completionDate: '2026-11-20', performedBy: 'Self', timeZone: 'UTC' });
    expect(ok).toBe(true);
    expect(command.getNextDueDate()).toBeNull();
    expect(repo.services[0]).toMatchObject({ taskId: null, applianceId: APPLIANCE_A });
    expect(repo.tasks.find((t) => t.taskId === TASK_A)!.nextDueDate).toBe('2026-11-04');
  });

  it("UT-07-10 MC-04: another homeowner's task or appliance is answered as not found", async () => {
    const task = await run({ ...base, taskId: TASK_B });
    expect(task.command.getErrorCode()).toBe('NOT_FOUND');
    expect(task.repo.services).toHaveLength(0);
    const repair = await run({ applianceId: APPLIANCE_B, completionDate: '2026-11-20', performedBy: 'Self' });
    expect(repair.command.getErrorCode()).toBe('NOT_FOUND');
  });

  it('UT-07-11 E.3: a database error saves nothing, keeps the due date and removes the stored attachment', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveServiceAndUpdateTask');
    const { ok, command } = await run({ ...base, attachment: file(makePdf()) }, repo);
    expect(ok).toBe(false);
    expect(command.getErrorMessage()).toBe(MSG.service.serverError);
    expect(command.getNextDueDate()).toBeNull();
    expect(repo.services).toHaveLength(0);
    expect(repo.tasks.find((t) => t.taskId === TASK_A)!.nextDueDate).toBe('2026-11-04');
    expect(repo.calls).toContain('discardFile');
    expect(repo.files.size).toBe(0);
  });

  it('UT-07-12 E.3: a storage error saves no record', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveAttachment');
    const { ok } = await run({ ...base, attachment: file(makePdf()) }, repo);
    expect(ok).toBe(false);
    expect(repo.calls).not.toContain('saveServiceAndUpdateTask');
  });
});
