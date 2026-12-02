// CreateScheduleCommand: AHMA-06 Create Maintenance Schedule. Validates the task and checks that
// the appliance belongs to the homeowner (MC-04).
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { NewTask, ScheduleDetails } from '../types';
import { Command, length, text } from './Command';
import { parseIsoDate, todayIn } from './dates';

const PRIORITIES = ['High', 'Medium', 'Low'] as const;

export class CreateScheduleCommand extends Command {
  private readonly userId: string;
  private readonly details: ScheduleDetails;
  private task: NewTask | null = null;
  private taskId = '';

  constructor(userId: string, details: ScheduleDetails, repository: RepositoryOperations) {
    super(repository);
    this.userId = userId;
    this.details = details ?? {};
  }

  /** Supporting operations: the saved task and its next due date (the first due date). */
  getTaskId(): string {
    return this.taskId;
  }

  getNextDueDate(): string | null {
    return this.task?.nextDueDate ?? null;
  }

  async execute(): Promise<boolean> {
    if (!this.validate(this.details)) return false;
    try {
      // MC-04: a homeowner can create schedules only for their own appliances.
      if (!(await this.repository.isApplianceOwner(this.userId, this.task!.applianceId))) {
        this.task = null;
        return this.fail('NOT_FOUND', MSG.app.notFound, { applianceId: MSG.app.notFound });
      }
      this.taskId = await this.repository.saveTask(this.userId, this.task!);
      return true;
    } catch {
      // E.4: a server or database error. No task is saved.
      this.task = null;
      return this.fail('SERVER_ERROR', MSG.schedule.serverError, {});
    }
  }

  /** E.1 to E.3: all four fields are required; the next due date of the task is the first due date. */
  private validate(details: ScheduleDetails): boolean {
    const errors: Record<string, string> = {};
    const applianceId = text(details.applianceId);
    if (applianceId === '') errors.applianceId = MSG.schedule.applianceRequired;

    const description = text(details.description);
    if (length(description) < RULES.taskDescription.min || length(description) > RULES.taskDescription.max || description.includes('\u0000')) {
      errors.description = MSG.schedule.descriptionInvalid;
    }

    const rawFrequency = text(details.frequencyDays);
    const frequencyDays = /^\d{1,5}$/.test(rawFrequency) ? Number(rawFrequency) : NaN;
    if (!Number.isInteger(frequencyDays) || frequencyDays < RULES.frequencyDays.min || frequencyDays > RULES.frequencyDays.max) {
      errors.frequencyDays = MSG.schedule.frequencyInvalid;
    }

    const firstDueDate = text(details.firstDueDate);
    if (firstDueDate === '') errors.firstDueDate = MSG.schedule.dueDateRequired;
    // Today is allowed; a date in the past is not.
    else if (!parseIsoDate(firstDueDate) || firstDueDate < todayIn(details.timeZone)) {
      errors.firstDueDate = MSG.schedule.dueDateInvalid;
    }

    const priority = text(details.priority);
    if (!(PRIORITIES as readonly string[]).includes(priority)) errors.priority = MSG.schedule.priorityInvalid;

    if (Object.keys(errors).length > 0) {
      this.fail('INVALID_INPUT', MSG.schedule.fixErrors, errors);
      return false;
    }
    this.task = {
      applianceId,
      description,
      frequencyDays,
      nextDueDate: firstDueDate,
      priority: priority as NewTask['priority'],
    };
    return true;
  }
}
