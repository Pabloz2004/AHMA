import { describe, expect, it } from 'vitest';
import { CreateScheduleCommand } from '../../src/applogic/CreateScheduleCommand';
import { addDays, todayIn } from '../../src/applogic/dates';
import { MSG } from '../../src/config/rules';
import { APPLIANCE_A, APPLIANCE_B, FakeRepository, USER_A } from '../helpers/fakeRepository';

const TZ = 'America/New_York';
const today = () => todayIn(TZ);
const valid = () => ({ applianceId: APPLIANCE_A, description: 'Clean the outdoor coil', frequencyDays: '180', firstDueDate: addDays(today(), 7), priority: 'Medium', timeZone: TZ });

async function run(details: Record<string, unknown>, repo = new FakeRepository()) {
  const command = new CreateScheduleCommand(USER_A, details, repo);
  const ok = await command.execute();
  return { ok, command, repo };
}

describe('CreateScheduleCommand (AHMA-06)', () => {
  it('UT-06-01 saves the task; its next due date is the first due date', async () => {
    const input = valid();
    const { ok, command, repo } = await run(input);
    expect(ok).toBe(true);
    const saved = repo.tasks.at(-1)!;
    expect(saved).toMatchObject({ applianceId: APPLIANCE_A, description: 'Clean the outdoor coil', frequencyDays: 180, nextDueDate: input.firstDueDate, priority: 'Medium' });
    expect(command.getTaskId()).toBe(saved.taskId);
    expect(command.getNextDueDate()).toBe(input.firstDueDate);
  });

  it('UT-06-02 E.2: today is allowed as the first due date', async () => {
    expect((await run({ ...valid(), firstDueDate: today() })).ok).toBe(true);
  });

  it('UT-06-03 E.1: the frequency must be a positive whole number', async () => {
    for (const bad of ['0', '-5', '1.5', 'abc', '', '3651']) {
      const { ok, command } = await run({ ...valid(), frequencyDays: bad });
      expect(ok).toBe(false);
      expect(command.getFieldErrors().frequencyDays).toBe(MSG.schedule.frequencyInvalid);
    }
    expect((await run({ ...valid(), frequencyDays: '3650' })).ok).toBe(true);
    expect((await run({ ...valid(), frequencyDays: 1 })).ok).toBe(true);
  });

  it('UT-06-04 E.2: a first due date in the past or not a real date is highlighted', async () => {
    expect((await run({ ...valid(), firstDueDate: addDays(today(), -1) })).command.getFieldErrors().firstDueDate).toBe(MSG.schedule.dueDateInvalid);
    expect((await run({ ...valid(), firstDueDate: '2027-02-30' })).command.getFieldErrors().firstDueDate).toBe(MSG.schedule.dueDateInvalid);
    expect((await run({ ...valid(), firstDueDate: '12/01/2027' })).ok).toBe(false);
  });

  it('UT-06-05 E.3: every blank required field is highlighted', async () => {
    const { ok, command, repo } = await run({ timeZone: TZ });
    expect(ok).toBe(false);
    expect(Object.keys(command.getFieldErrors()).sort()).toEqual(['applianceId', 'description', 'firstDueDate', 'frequencyDays', 'priority']);
    expect(command.getFieldErrors().firstDueDate).toBe(MSG.schedule.dueDateRequired);
    expect(repo.calls).not.toContain('saveTask');
  });

  it('UT-06-06 the priority is High, Medium or Low; the description 1 to 200 characters', async () => {
    expect((await run({ ...valid(), priority: 'Urgent' })).command.getFieldErrors().priority).toBe(MSG.schedule.priorityInvalid);
    expect((await run({ ...valid(), description: 'd'.repeat(201) })).command.getFieldErrors().description).toBe(MSG.schedule.descriptionInvalid);
    expect((await run({ ...valid(), description: 'd'.repeat(200), priority: 'Low' })).ok).toBe(true);
  });

  it("UT-06-07 MC-04: a schedule for another homeowner's appliance is refused as not found", async () => {
    const { ok, command, repo } = await run({ ...valid(), applianceId: APPLIANCE_B });
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('NOT_FOUND');
    expect(repo.calls).not.toContain('saveTask');
    expect(command.getNextDueDate()).toBeNull();
  });

  it('UT-06-08 E.4: a database error saves no task and shows an error', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveTask');
    const before = repo.tasks.length;
    const { ok, command } = await run(valid(), repo);
    expect(ok).toBe(false);
    expect(command.getErrorMessage()).toBe(MSG.schedule.serverError);
    expect(repo.tasks).toHaveLength(before);
  });

  it("UT-06-09 'today' is today in the homeowner's time zone", async () => {
    // Pick a zone where today differs from another zone at some times; both must accept their own today.
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const { ok } = await run({ ...valid(), firstDueDate: todayIn(zone), timeZone: zone });
      expect(ok).toBe(true);
    }
    // An invalid time zone falls back to the server's time zone.
    expect((await run({ ...valid(), firstDueDate: todayIn(undefined), timeZone: 'Not/AZone' })).ok).toBe(true);
  });
});
