// An in-memory fake of RepositoryInterface for the Command unit tests.
import type { RepositoryOperations } from '../../src/datastore/repos-interface/RepositoryInterface';
import type {
  ApplianceModelInfo, ApplianceSummary, NewAppliance, NewDiagnosis, NewHomeowner, NewServiceRecord, NewTask,
  SessionOwner, StoredFile, TaskSummary,
} from '../../src/types';

export interface FakeHomeowner extends NewHomeowner {
  userId: string;
  failedLoginCount: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
}
export interface FakeSession { sessionId: string; userId: string; createdAt: Date; expiresAt: Date; state: 'active' | 'ended' }
export interface FakeAppliance extends NewAppliance { applianceId: string; userId: string }
export interface FakeTask extends NewTask { taskId: string }

export const USER_A = '11111111-1111-4111-8111-111111111111';
export const USER_B = '22222222-2222-4222-8222-222222222222';
export const APPLIANCE_A = 'a1111111-0000-4000-8000-000000000001';
export const APPLIANCE_A_NO_MODEL = 'a1111111-0000-4000-8000-000000000003';
export const APPLIANCE_B = 'a2222222-0000-4000-8000-000000000001';
export const TASK_A = 'b1111111-0000-4000-8000-000000000001';
export const TASK_B = 'b2222222-0000-4000-8000-000000000001';

let counter = 0;
const newId = () => `f0000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

export class FakeRepository implements RepositoryOperations {
  homeowners: FakeHomeowner[] = [];
  sessions: FakeSession[] = [];
  appliances: FakeAppliance[] = [];
  diagnoses: NewDiagnosis[] = [];
  tasks: FakeTask[] = [];
  services: Array<NewServiceRecord & { serviceId: string }> = [];
  files = new Map<string, Buffer>();
  /** Name of an operation that should throw, to simulate a server or database error. */
  failOn = new Set<string>();
  calls: string[] = [];

  constructor() {
    this.appliances.push(
      { applianceId: APPLIANCE_A, userId: USER_A, name: 'Central HVAC unit', type: 'HVAC', brand: 'Carrier', model: '24ACC636A003', dateAcquired: null, warrantyMonths: 0, photoUrl: null },
      { applianceId: APPLIANCE_A_NO_MODEL, userId: USER_A, name: 'Washing machine', type: 'Washing machine', brand: 'LG', model: null, dateAcquired: null, warrantyMonths: 0, photoUrl: null },
      { applianceId: APPLIANCE_B, userId: USER_B, name: 'Garage water heater', type: 'Water heater', brand: 'Rheem', model: 'XE50', dateAcquired: null, warrantyMonths: 0, photoUrl: null },
    );
    this.tasks.push(
      { taskId: TASK_A, applianceId: APPLIANCE_A, description: 'Replace HVAC filter', frequencyDays: 90, nextDueDate: '2026-11-04', priority: 'High' },
      { taskId: TASK_B, applianceId: APPLIANCE_B, description: 'Flush tank', frequencyDays: 365, nextDueDate: '2027-05-20', priority: 'Low' },
    );
  }

  private check(operation: string): void {
    this.calls.push(operation);
    if (this.failOn.has(operation)) throw new Error(`Simulated failure in ${operation}`);
  }

  private byEmail(email: string): FakeHomeowner | undefined {
    return this.homeowners.find((h) => h.email.toLowerCase() === email.toLowerCase());
  }

  addHomeowner(h: Partial<FakeHomeowner> & { email: string; passwordHash: string }): FakeHomeowner {
    const homeowner: FakeHomeowner = {
      userId: h.userId ?? USER_A, fullName: h.fullName ?? 'Test Homeowner', email: h.email,
      passwordHash: h.passwordHash, twoFactorEnabled: h.twoFactorEnabled ?? false,
      failedLoginCount: h.failedLoginCount ?? 0, lockedUntil: h.lockedUntil ?? null, lastLoginAt: null,
    };
    this.homeowners.push(homeowner);
    return homeowner;
  }

  async emailExists(email: string) { this.check('emailExists'); return this.byEmail(email) !== undefined; }
  async saveHomeowner(details: NewHomeowner) {
    this.check('saveHomeowner');
    this.homeowners.push({ ...details, userId: newId(), failedLoginCount: 0, lockedUntil: null, lastLoginAt: null });
    return true;
  }
  async getPasswordHash(email: string) { this.check('getPasswordHash'); return this.byEmail(email)?.passwordHash ?? null; }
  async isAccountLocked(email: string, now: Date = new Date()) {
    this.check('isAccountLocked');
    const until = this.byEmail(email)?.lockedUntil ?? null;
    return until !== null && until.getTime() > now.getTime();
  }
  async getLockedUntil(email: string) { this.check('getLockedUntil'); return this.byEmail(email)?.lockedUntil ?? null; }
  async recordFailedLogin(email: string, maxCount: number) {
    this.check('recordFailedLogin');
    const h = this.byEmail(email);
    if (!h) return 0;
    h.failedLoginCount = Math.min(h.failedLoginCount + 1, maxCount);
    if (h.failedLoginCount > 5) throw new Error('check constraint');
    return h.failedLoginCount;
  }
  async lockAccount(email: string, lockedUntil: Date) { this.check('lockAccount'); this.byEmail(email)!.lockedUntil = lockedUntil; return true; }
  async resetFailedLogins(email: string) {
    this.check('resetFailedLogins');
    const h = this.byEmail(email)!;
    h.failedLoginCount = 0;
    h.lockedUntil = null;
    return true;
  }
  async createSession(email: string, createdAt: Date, expiresAt: Date) {
    this.check('createSession');
    const session: FakeSession = { sessionId: newId(), userId: this.byEmail(email)!.userId, createdAt, expiresAt, state: 'active' };
    this.sessions.push(session);
    return session.sessionId;
  }
  async recordLogin(email: string, loginTime: Date) { this.check('recordLogin'); this.byEmail(email)!.lastLoginAt = loginTime; return true; }
  async isSessionActive(sessionId: string, now: Date = new Date()) {
    this.check('isSessionActive');
    const s = this.sessions.find((x) => x.sessionId === sessionId);
    return s !== undefined && s.state === 'active' && s.expiresAt.getTime() > now.getTime();
  }
  async invalidateSession(sessionId: string) {
    this.check('invalidateSession');
    const s = this.sessions.find((x) => x.sessionId === sessionId);
    if (s) s.state = 'ended';
    return s !== undefined;
  }
  async findSessionOwner(sessionId: string, now: Date = new Date()): Promise<SessionOwner | null> {
    if (!(await this.isSessionActive(sessionId, now))) return null;
    const s = this.sessions.find((x) => x.sessionId === sessionId)!;
    const h = this.homeowners.find((x) => x.userId === s.userId);
    return h ? { userId: h.userId, fullName: h.fullName, email: h.email } : null;
  }
  async saveImage(image: Buffer, extension: 'jpg' | 'png', userId: string) {
    this.check('saveImage');
    const url = `/api/files/images/${newId()}.${extension}`;
    this.files.set(url, image);
    void userId;
    return url;
  }
  async saveAppliance(userId: string, details: NewAppliance) {
    this.check('saveAppliance');
    const applianceId = newId();
    this.appliances.push({ ...details, applianceId, userId });
    return applianceId;
  }
  async discardFile(fileUrl: string) { this.calls.push('discardFile'); this.files.delete(fileUrl); }
  async findAppliancesByUser(userId: string): Promise<ApplianceSummary[]> {
    this.check('findAppliancesByUser');
    return this.appliances.filter((a) => a.userId === userId).map((a) => ({
      applianceId: a.applianceId, name: a.name, type: a.type, brand: a.brand, model: a.model,
      dateAcquired: a.dateAcquired, warrantyMonths: a.warrantyMonths, hasPhoto: a.photoUrl !== null, status: 'Active',
    }));
  }
  async findApplianceModel(applianceId: string): Promise<ApplianceModelInfo | null> {
    this.check('findApplianceModel');
    const a = this.appliances.find((x) => x.applianceId === applianceId);
    return a ? { model: a.model ?? '', type: a.type ?? '', name: a.name } : null;
  }
  async saveDiagnosis(details: NewDiagnosis) { this.check('saveDiagnosis'); this.diagnoses.push(details); return true; }
  async isApplianceOwner(userId: string, applianceId: string) {
    this.check('isApplianceOwner');
    return this.appliances.some((a) => a.applianceId === applianceId && a.userId === userId);
  }
  async isTaskOwner(userId: string, taskId: string) {
    this.check('isTaskOwner');
    const t = this.tasks.find((x) => x.taskId === taskId);
    return t !== undefined && this.appliances.some((a) => a.applianceId === t.applianceId && a.userId === userId);
  }
  async saveTask(userId: string, details: NewTask) {
    this.check('saveTask');
    void userId;
    const taskId = newId();
    this.tasks.push({ ...details, taskId });
    return taskId;
  }
  async findTasksByUser(userId: string): Promise<TaskSummary[]> {
    this.check('findTasksByUser');
    return this.tasks
      .map((t) => ({ t, a: this.appliances.find((a) => a.applianceId === t.applianceId)! }))
      .filter(({ a }) => a.userId === userId)
      .map(({ t, a }) => ({ ...t, applianceName: a.name, status: 'Active' }));
  }
  async findTaskFrequency(taskId: string) { this.check('findTaskFrequency'); return this.tasks.find((t) => t.taskId === taskId)?.frequencyDays ?? null; }
  async findTaskAppliance(taskId: string) { this.check('findTaskAppliance'); return this.tasks.find((t) => t.taskId === taskId)?.applianceId ?? null; }
  async saveAttachment(attachment: Buffer, extension: 'jpg' | 'png' | 'pdf', userId: string) {
    this.check('saveAttachment');
    void userId;
    const url = `/api/files/attachments/${newId()}.${extension}`;
    this.files.set(url, attachment);
    return url;
  }
  async saveServiceAndUpdateTask(details: NewServiceRecord, nextDueDate: string | null) {
    this.check('saveServiceAndUpdateTask');
    const serviceId = newId();
    this.services.push({ ...details, serviceId });
    if (details.taskId && nextDueDate) this.tasks.find((t) => t.taskId === details.taskId)!.nextDueDate = nextDueDate;
    return serviceId;
  }
  async findStoredFile(userId: string, fileUrl: string): Promise<StoredFile | null> {
    void userId;
    const data = this.files.get(fileUrl);
    return data ? { data, contentType: 'application/octet-stream' } : null;
  }
}
