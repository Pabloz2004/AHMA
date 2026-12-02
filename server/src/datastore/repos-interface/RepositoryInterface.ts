// RepositoryInterface (package Repos-interface): the only way from AppLogic to the data.
// It works only through DBController and holds no business rule of a use case.
import { DBController } from '../database/DBController';
import type {
  ApplianceModelInfo,
  ApplianceSummary,
  NewAppliance,
  NewDiagnosis,
  NewHomeowner,
  NewServiceRecord,
  NewTask,
  SessionOwner,
  StoredFile,
  TaskSummary,
} from '../../types';

export class RepositoryInterface {
  constructor(private readonly db: DBController = DBController.getInstance()) {}

  // ---------- AHMA-01 Register ----------

  async emailExists(email: string): Promise<boolean> {
    return (await this.db.findHomeownerByEmail(email)) !== null;
  }

  async saveHomeowner(details: NewHomeowner): Promise<boolean> {
    return this.db.insertHomeowner(details);
  }

  // ---------- AHMA-02 Log In ----------

  /** The stored password hash, or null when no account has this email. */
  async getPasswordHash(email: string): Promise<string | null> {
    return (await this.db.findHomeownerByEmail(email))?.passwordHash ?? null;
  }

  /** True while the account has a lock that ends after `now`. */
  async isAccountLocked(email: string, now: Date = new Date()): Promise<boolean> {
    const lockedUntil = (await this.db.findHomeownerByEmail(email))?.lockedUntil ?? null;
    return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
  }

  /** The end of the account's lock, or null when it has none. */
  async getLockedUntil(email: string): Promise<Date | null> {
    return (await this.db.findHomeownerByEmail(email))?.lockedUntil ?? null;
  }

  /** Adds 1 to the failed-login count (never above `maxCount`) and returns the new count. */
  async recordFailedLogin(email: string, maxCount: number): Promise<number> {
    const homeowner = await this.db.findHomeownerByEmail(email);
    if (!homeowner) return 0;
    const count = Math.min(homeowner.failedLoginCount + 1, maxCount);
    await this.db.updateFailedLogins(email, count);
    return count;
  }

  async lockAccount(email: string, lockedUntil: Date): Promise<boolean> {
    return this.db.updateLockedUntil(email, lockedUntil);
  }

  /** Sets the failed-login count to 0 and removes any lock. */
  async resetFailedLogins(email: string): Promise<boolean> {
    const counted = await this.db.updateFailedLogins(email, 0);
    await this.db.updateLockedUntil(email, null);
    return counted;
  }

  /** Creates an active session for the account of this email and returns its id. */
  async createSession(email: string, createdAt: Date, expiresAt: Date): Promise<string> {
    const homeowner = await this.db.findHomeownerByEmail(email);
    if (!homeowner) throw new Error('No account for the session.');
    return this.db.insertSession(homeowner.userId, createdAt, expiresAt);
  }

  async recordLogin(email: string, loginTime: Date): Promise<boolean> {
    return this.db.updateLastLogin(email, loginTime);
  }

  // ---------- AHMA-03 Log Out and the session check ----------

  /** True when the session exists, is 'active' and has not reached its expiresAt time. */
  async isSessionActive(sessionId: string, now: Date = new Date()): Promise<boolean> {
    if (!isUuid(sessionId)) return false;
    const session = await this.db.findSessionById(sessionId);
    return session !== null && session.state === 'active' && session.expiresAt.getTime() > now.getTime();
  }

  async invalidateSession(sessionId: string): Promise<boolean> {
    if (!isUuid(sessionId)) return false;
    return this.db.updateSessionState(sessionId, 'ended');
  }

  /** The homeowner of an active session, or null. */
  async findSessionOwner(sessionId: string, now: Date = new Date()): Promise<SessionOwner | null> {
    if (!(await this.isSessionActive(sessionId, now))) return null;
    const session = await this.db.findSessionById(sessionId);
    if (!session) return null;
    const homeowner = await this.db.findHomeownerById(session.userId);
    if (!homeowner) return null;
    return { userId: homeowner.userId, fullName: homeowner.fullName, email: homeowner.email };
  }

  // ---------- AHMA-04 Add Appliance ----------

  /** Stores the photo in private storage and returns its URL. */
  async saveImage(image: Buffer, extension: 'jpg' | 'png', userId: string): Promise<string> {
    return this.db.storeImage(image, extension, userId);
  }

  /** Saves the appliance and returns its new applianceId. */
  async saveAppliance(userId: string, details: NewAppliance): Promise<string> {
    return this.db.insertAppliance(userId, details);
  }

  /** Removes a stored file that no record refers to (after a failed save). */
  async discardFile(fileUrl: string, userId: string): Promise<void> {
    await this.db.deleteStoredFile(fileUrl, userId);
  }

  async findAppliancesByUser(userId: string): Promise<ApplianceSummary[]> {
    const appliances = await this.db.findAppliancesByUserId(userId);
    return appliances.map((a) => ({
      applianceId: a.applianceId,
      name: a.name,
      type: a.type,
      brand: a.brand,
      model: a.model,
      dateAcquired: a.dateAcquired,
      warrantyMonths: a.warrantyMonths,
      hasPhoto: a.photoUrl !== null,
      status: a.status,
    }));
  }

  // ---------- AHMA-05 Diagnose ----------

  /** The model, type and name of an appliance (no personal data), or null when it does not exist. */
  async findApplianceModel(applianceId: string): Promise<ApplianceModelInfo | null> {
    if (!isUuid(applianceId)) return null;
    const appliance = await this.db.findApplianceById(applianceId);
    if (!appliance) return null;
    return { model: appliance.model ?? '', type: appliance.type ?? '', name: appliance.name };
  }

  async saveDiagnosis(details: NewDiagnosis): Promise<boolean> {
    await this.db.insertDiagnosis(details);
    return true;
  }

  // ---------- Owner checks (misuse case MC-04) ----------

  async isApplianceOwner(userId: string, applianceId: string): Promise<boolean> {
    if (!isUuid(applianceId)) return false;
    const appliance = await this.db.findApplianceById(applianceId);
    return appliance !== null && appliance.userId === userId;
  }

  async isTaskOwner(userId: string, taskId: string): Promise<boolean> {
    if (!isUuid(taskId)) return false;
    const task = await this.db.findTaskById(taskId);
    if (!task) return false;
    return this.isApplianceOwner(userId, task.applianceId);
  }

  // ---------- AHMA-06 Create Schedule ----------

  /** Saves the task and returns its new taskId. */
  async saveTask(userId: string, details: NewTask): Promise<string> {
    if (!(await this.isApplianceOwner(userId, details.applianceId))) throw new Error('Appliance not found.');
    return this.db.insertTask(details);
  }

  async findTasksByUser(userId: string): Promise<TaskSummary[]> {
    return this.db.findTasksByUserId(userId);
  }

  // ---------- AHMA-07 Record Service ----------

  async findTaskFrequency(taskId: string): Promise<number | null> {
    if (!isUuid(taskId)) return null;
    return (await this.db.findTaskById(taskId))?.frequencyDays ?? null;
  }

  async findTaskAppliance(taskId: string): Promise<string | null> {
    if (!isUuid(taskId)) return null;
    return (await this.db.findTaskById(taskId))?.applianceId ?? null;
  }

  /** Stores the attachment in private storage and returns its URL. */
  async saveAttachment(attachment: Buffer, extension: 'jpg' | 'png' | 'pdf', userId: string): Promise<string> {
    return this.db.storeAttachment(attachment, extension, userId);
  }

  /**
   * Saves the service record and, for a scheduled task, updates the task's next due date.
   * Both writes run in one database transaction: both happen or neither does.
   * Returns the new serviceId.
   */
  async saveServiceAndUpdateTask(details: NewServiceRecord, nextDueDate: string | null): Promise<string> {
    return this.db.runInTransaction(async (tx) => {
      const record = await this.db.insertServiceRecord(details, tx);
      if (details.taskId !== null && nextDueDate !== null) {
        await this.db.updateNextDueDate(details.taskId, nextDueDate, tx);
      }
      return record.serviceId;
    });
  }

  // ---------- Stored files ----------

  /** A stored file of this homeowner, or null (also when it belongs to someone else). */
  async findStoredFile(userId: string, fileUrl: string): Promise<StoredFile | null> {
    if (!(await this.db.isFileReferencedByUser(userId, fileUrl))) return null;
    return this.db.readStoredFile(fileUrl, userId);
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** The public operations of RepositoryInterface. Commands depend on this shape, so unit tests can pass a fake. */
export type RepositoryOperations = { [K in keyof RepositoryInterface]: RepositoryInterface[K] };
