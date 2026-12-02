import { describe, expect, it } from 'vitest';
import { AddApplianceCommand } from '../../src/applogic/AddApplianceCommand';
import { todayIn } from '../../src/applogic/dates';
import { MSG } from '../../src/config/rules';
import { FakeRepository, USER_A } from '../helpers/fakeRepository';
import { makeCorruptJpeg, makeJpeg, makePdf, makePng } from '../helpers/images';

const file = (buffer: Buffer, originalName = 'plate.jpg', mimeType = 'image/jpeg') => ({ buffer, originalName, mimeType, size: buffer.length });
const details = { name: 'Basement dehumidifier', type: 'Dehumidifier', brand: 'Frigidaire', model: 'FFAD5033W1', dateAcquired: '2024-05-01', warrantyMonths: '24' };

async function run(input: Record<string, unknown>, repo = new FakeRepository()) {
  const command = new AddApplianceCommand(USER_A, input, repo);
  const ok = await command.execute();
  return { ok, command, repo, saved: repo.appliances.at(-1)! };
}

describe('AddApplianceCommand (AHMA-04)', () => {
  it('UT-04-01 saves an appliance with a JPEG photo of the rating plate', async () => {
    const { ok, saved, repo, command } = await run({ ...details, image: file(makeJpeg(1024, 768)) });
    expect(ok).toBe(true);
    expect(saved.userId).toBe(USER_A);
    expect(saved.name).toBe('Basement dehumidifier');
    expect(saved.warrantyMonths).toBe(24);
    expect(saved.photoUrl).toMatch(/^\/api\/files\/images\/.+\.jpg$/);
    expect(repo.files.has(saved.photoUrl!)).toBe(true);
    expect(command.getApplianceId()).toBe(saved.applianceId);
  });

  it('UT-04-02 accepts a PNG photo in portrait orientation (480 x 640)', async () => {
    const { ok, saved } = await run({ ...details, image: file(makePng(480, 640), 'plate.png', 'image/png') });
    expect(ok).toBe(true);
    expect(saved.photoUrl).toMatch(/\.png$/);
  });

  it('UT-04-03 A.2: adds the appliance by name only, without a photo', async () => {
    const { ok, saved } = await run({ name: 'Garage freezer' });
    expect(ok).toBe(true);
    expect(saved).toMatchObject({ name: 'Garage freezer', type: null, brand: null, model: null, dateAcquired: null, warrantyMonths: 0, photoUrl: null });
  });

  it('UT-04-04 A.3: identification and date acquired may be blank', async () => {
    const { ok, saved } = await run({ name: 'Dryer', type: '', brand: ' ', model: '', dateAcquired: '', warrantyMonths: '0' });
    expect(ok).toBe(true);
    expect(saved.dateAcquired).toBeNull();
  });

  it('UT-04-05 the name is required and at most 70 characters', async () => {
    expect((await run({ ...details, name: '' })).command.getFieldErrors().name).toBe(MSG.appliance.nameInvalid);
    expect((await run({ ...details, name: 'n'.repeat(71) })).ok).toBe(false);
    expect((await run({ ...details, name: 'n'.repeat(70) })).ok).toBe(true);
  });

  it('UT-04-06 the date acquired is a real date and not in the future', async () => {
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect((await run({ ...details, dateAcquired: tomorrow })).command.getFieldErrors().dateAcquired).toBe(MSG.appliance.dateInvalid);
    expect((await run({ ...details, dateAcquired: '2025-02-30' })).ok).toBe(false);
    expect((await run({ ...details, dateAcquired: todayIn('UTC') , timeZone: 'UTC' })).ok).toBe(true);
  });

  it('UT-04-07 the warranty is a whole number of months from 0 to 600', async () => {
    for (const bad of ['-1', '601', '1.5', 'abc', '12 months']) {
      expect((await run({ ...details, warrantyMonths: bad })).command.getFieldErrors().warrantyMonths).toBe(MSG.appliance.warrantyInvalid);
    }
    expect((await run({ ...details, warrantyMonths: '600' })).ok).toBe(true);
  });

  it('UT-04-08 E.1: a corrupt image is refused and a new image is requested', async () => {
    const { ok, command, repo } = await run({ ...details, image: file(makeCorruptJpeg()) });
    expect(ok).toBe(false);
    expect(command.getFieldErrors().image).toBe(MSG.appliance.imageInvalid);
    expect(command.getErrorMessage()).toBe(MSG.appliance.imageInvalid);
    expect(repo.files.size).toBe(0);
  });

  it('UT-04-09 E.1: an image larger than 10 MB is refused', async () => {
    const big = Buffer.concat([makeJpeg(800, 600), Buffer.alloc(10 * 1024 * 1024)]);
    expect((await run({ ...details, image: file(big) })).command.getFieldErrors().image).toBe(MSG.appliance.imageInvalid);
  });

  it('UT-04-10 the format is checked from the content, not the name: a PDF named .jpg is refused', async () => {
    expect((await run({ ...details, image: file(makePdf(), 'plate.jpg', 'image/jpeg') })).ok).toBe(false);
  });

  it('UT-04-11 quality: an image smaller than 640 x 480 is refused', async () => {
    const { command } = await run({ ...details, image: file(makeJpeg(320, 240)) });
    expect(command.getFieldErrors().image).toBe(MSG.appliance.imageTooSmall);
  });

  it('UT-04-12 a database error leaves no stored photo behind', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveAppliance');
    const { ok, command } = await run({ ...details, image: file(makeJpeg(800, 600)) }, repo);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('SERVER_ERROR');
    expect(repo.calls).toContain('discardFile');
    expect(repo.files.size).toBe(0);
  });
});
