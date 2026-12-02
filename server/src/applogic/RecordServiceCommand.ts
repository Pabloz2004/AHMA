// RecordServiceCommand: AHMA-07 Record Completed Service. Validates the service, computes the
// next due date and saves the record and the task update together. Keeps nextDueDate.
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { NewServiceRecord, ServiceDetails, UploadedFile } from '../types';
import { Command, length, text } from './Command';
import { addDays, parseIsoDate, todayIn } from './dates';
import { detectFileType } from './fileChecks';

const PERFORMED_BY = ['Self', 'Service Provider'] as const;

export class RecordServiceCommand extends Command {
  private readonly userId: string;
  private readonly details: ServiceDetails;
  private nextDueDate: string | null = null;
  private record: Omit<NewServiceRecord, 'applianceId' | 'attachmentUrl'> & { applianceId: string | null } | null = null;
  private attachmentType: 'jpg' | 'png' | 'pdf' | null = null;
  private serviceId = '';

  constructor(userId: string, details: ServiceDetails, repository: RepositoryOperations) {
    super(repository);
    this.userId = userId;
    this.details = details ?? {};
  }

  /** The task's new next due date, or null for a repair (A.2). */
  getNextDueDate(): string | null {
    return this.nextDueDate;
  }

  getServiceId(): string {
    return this.serviceId;
  }

  async execute(): Promise<boolean> {
    if (!this.validate(this.details)) return false;
    const record = this.record!;
    let applianceId: string;
    let nextDueDate: string | null = null;
    try {
      if (record.taskId !== null) {
        // MC-04: only the homeowner's own task. Another homeowner's task is "not found".
        const frequencyDays = (await this.repository.isTaskOwner(this.userId, record.taskId))
          ? await this.repository.findTaskFrequency(record.taskId)
          : null;
        const taskAppliance = frequencyDays !== null ? await this.repository.findTaskAppliance(record.taskId) : null;
        if (frequencyDays === null || taskAppliance === null) {
          return this.fail('NOT_FOUND', MSG.app.notFound, { taskId: MSG.app.notFound });
        }
        applianceId = taskAppliance;
        // Step 5: the completion date plus the task's frequency in days.
        nextDueDate = this.computeNextDueDate(record.completionDate, frequencyDays);
      } else {
        // A.2: a repair of one of the homeowner's appliances; no next due date.
        if (!(await this.repository.isApplianceOwner(this.userId, record.applianceId!))) {
          return this.fail('NOT_FOUND', MSG.app.notFound, { applianceId: MSG.app.notFound });
        }
        applianceId = record.applianceId!;
      }
    } catch {
      return this.fail('SERVER_ERROR', MSG.service.serverError, {});
    }

    // Step 6: store the attachment, then save the record and the task update in one transaction.
    let attachmentUrl: string | null = null;
    try {
      if (this.details.attachment && this.attachmentType) {
        attachmentUrl = await this.repository.saveAttachment(this.details.attachment.buffer, this.attachmentType, this.userId);
      }
      this.serviceId = await this.repository.saveServiceAndUpdateTask({ ...record, applianceId, attachmentUrl }, nextDueDate);
      this.nextDueDate = nextDueDate;
      return true;
    } catch {
      // E.3: nothing is saved, the task keeps its previous next due date, and no stored file is left behind.
      if (attachmentUrl) await this.repository.discardFile(attachmentUrl, this.userId).catch(() => undefined);
      this.nextDueDate = null;
      return this.fail('SERVER_ERROR', MSG.service.serverError, {});
    }
  }

  /** Rules a to e of step 4 (E.1 and E.2). */
  private validate(details: ServiceDetails): boolean {
    const errors: Record<string, string> = {};
    const taskId = text(details.taskId);
    const applianceId = text(details.applianceId);
    if (taskId === '' && applianceId === '') errors.taskId = MSG.service.taskRequired;

    // a. A valid date that is not in the future (in the homeowner's time zone).
    const completionDate = text(details.completionDate);
    if (!parseIsoDate(completionDate) || completionDate > todayIn(details.timeZone)) {
      errors.completionDate = MSG.service.dateInvalid;
    }

    const performedBy = text(details.performedBy);
    if (!(PERFORMED_BY as readonly string[]).includes(performedBy)) errors.performedBy = MSG.service.performedByInvalid;

    // c. The provider name, if Service Provider was selected, is 1 to 70 characters.
    let providerName: string | null = null;
    if (performedBy === 'Service Provider') {
      const name = text(details.providerName);
      if (length(name) < RULES.providerName.min || length(name) > RULES.providerName.max || name.includes('\u0000')) {
        errors.providerName = MSG.service.providerInvalid;
      } else providerName = name;
    }

    // b. The cost, if entered, is from $0.00 to $99,999.99.
    let cost: string | null = null;
    const rawCost = text(details.cost).replace(/^\$/, '').replace(/,/g, '');
    if (rawCost !== '') {
      const value = /^\d{1,5}(\.\d{1,2})?$/.test(rawCost) ? Number(rawCost) : NaN;
      if (!Number.isFinite(value) || value < RULES.cost.min || value > RULES.cost.max) errors.cost = MSG.service.costInvalid;
      else cost = value.toFixed(2);
    }

    // d. The notes, if entered, are at most 500 characters (plain text).
    const notes = text(details.notes);
    if (length(notes) > RULES.notes.max || notes.includes('\u0000')) errors.notes = MSG.service.notesInvalid;

    // e. The attachment, if added, is a JPEG, PNG or PDF file of at most 10 MB (type checked from its content).
    if (details.attachment && !this.validateAttachment(details.attachment)) errors.attachment = MSG.service.attachmentInvalid;

    if (Object.keys(errors).length > 0) {
      const message = errors.completionDate && Object.keys(errors).length === 1 ? errors.completionDate : MSG.service.fixErrors;
      this.fail('INVALID_INPUT', message, errors);
      return false;
    }
    this.record = {
      taskId: taskId === '' ? null : taskId,
      applianceId: taskId === '' ? applianceId : null,
      completionDate,
      performedBy: performedBy as NewServiceRecord['performedBy'],
      providerName,
      cost,
      notes: notes === '' ? null : notes,
    };
    return true;
  }

  private validateAttachment(attachment: UploadedFile): boolean {
    const type = detectFileType(attachment.buffer);
    if (attachment.buffer.length === 0 || attachment.buffer.length > RULES.attachment.maxBytes || type === null) return false;
    this.attachmentType = type;
    return true;
  }

  /** The completion date plus the frequency in days (11/04/2026 + 90 days = 02/02/2027). */
  private computeNextDueDate(completionDate: string, frequencyDays: number): string {
    return addDays(completionDate, frequencyDays);
  }
}
