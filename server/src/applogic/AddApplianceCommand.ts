// AddApplianceCommand: AHMA-04 Add Appliance. Validates the photo and the details and saves the appliance.
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { ApplianceDetails, NewAppliance, UploadedFile } from '../types';
import { Command, length, text } from './Command';
import { todayIn, parseIsoDate } from './dates';
import { decodeImageSize, detectFileType } from './fileChecks';

export class AddApplianceCommand extends Command {
  private readonly userId: string;
  private readonly details: ApplianceDetails;
  private appliance: NewAppliance | null = null;
  private imageType: 'jpg' | 'png' | null = null;
  private applianceId = '';

  constructor(userId: string, details: ApplianceDetails, repository: RepositoryOperations) {
    super(repository);
    this.userId = userId;
    this.details = details ?? {};
  }

  /** The id of the saved appliance (supporting operation, used for the follow-up links). */
  getApplianceId(): string {
    return this.applianceId;
  }

  async execute(): Promise<boolean> {
    const imageValid = this.details.image ? this.validateImage(this.details.image) : true;
    const detailsValid = this.validateDetails(this.details);
    if (!imageValid || !detailsValid) {
      const message = !imageValid && detailsValid ? this.fieldErrors.image : MSG.appliance.fixErrors;
      return this.fail('INVALID_INPUT', message);
    }
    let photoUrl: string | null = null;
    try {
      if (this.details.image && this.imageType) {
        photoUrl = await this.repository.saveImage(this.details.image.buffer, this.imageType, this.userId);
      }
      this.applianceId = await this.repository.saveAppliance(this.userId, { ...this.appliance!, photoUrl });
      return true;
    } catch {
      // No stored photo is left without an appliance.
      if (photoUrl) await this.repository.discardFile(photoUrl, this.userId).catch(() => undefined);
      return this.fail('SERVER_ERROR', MSG.appliance.serverError, {});
    }
  }

  /** Step 4 / E.1: format (JPEG or PNG by content), size (at most 10 MB) and quality (decodes, at least 640 x 480). */
  private validateImage(image: UploadedFile): boolean {
    const rules = RULES.photo;
    const type = detectFileType(image.buffer);
    if (image.buffer.length === 0 || image.buffer.length > rules.maxBytes || (type !== 'jpg' && type !== 'png')) {
      this.fieldErrors.image = MSG.appliance.imageInvalid;
      return false;
    }
    const size = decodeImageSize(image.buffer, type);
    if (!size) {
      this.fieldErrors.image = MSG.appliance.imageInvalid;
      return false;
    }
    // Either orientation: the longer side at least 640 px and the shorter side at least 480 px.
    const longSide = Math.max(size.width, size.height);
    const shortSide = Math.min(size.width, size.height);
    if (longSide < rules.minWidth || shortSide < rules.minHeight) {
      this.fieldErrors.image = MSG.appliance.imageTooSmall;
      return false;
    }
    this.imageType = type;
    return true;
  }

  /** Step 5, A.3: the name is required; identification and date acquired may be blank. */
  private validateDetails(details: ApplianceDetails): boolean {
    const errors: Record<string, string> = {};
    const name = text(details.name);
    if (length(name) < RULES.applianceName.min || length(name) > RULES.applianceName.max || name.includes('\u0000')) {
      errors.name = MSG.appliance.nameInvalid;
    }
    const optional: Record<'type' | 'brand' | 'model', string | null> = { type: null, brand: null, model: null };
    for (const field of ['type', 'brand', 'model'] as const) {
      const value = text(details[field]);
      if (length(value) > RULES.applianceField.max || value.includes('\u0000')) errors[field] = MSG.appliance.fieldTooLong;
      else optional[field] = value === '' ? null : value;
    }
    let dateAcquired: string | null = null;
    const rawDate = text(details.dateAcquired);
    if (rawDate !== '') {
      const parsed = parseIsoDate(rawDate);
      if (!parsed || rawDate > todayIn(details.timeZone)) errors.dateAcquired = MSG.appliance.dateInvalid;
      else dateAcquired = rawDate;
    }
    let warrantyMonths = 0;
    const rawWarranty = text(details.warrantyMonths);
    if (rawWarranty !== '') {
      const value = /^\d{1,4}$/.test(rawWarranty) ? Number(rawWarranty) : NaN;
      if (!Number.isInteger(value) || value < RULES.warrantyMonths.min || value > RULES.warrantyMonths.max) {
        errors.warrantyMonths = MSG.appliance.warrantyInvalid;
      } else warrantyMonths = value;
    }
    Object.assign(this.fieldErrors, errors);
    if (Object.keys(errors).length > 0) return false;
    this.appliance = { name, ...optional, dateAcquired, warrantyMonths, photoUrl: null };
    return true;
  }
}
