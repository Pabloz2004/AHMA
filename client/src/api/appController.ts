// The thin client module: the same operation names as AppController on the server.
// Each operation sends one REST call and returns the Boolean result; the getters return the
// result of the last call. The session id travels only in the HTTP-only cookie, which the
// browser cannot read, so the sessionId and userId parameters are accepted but not used.
import { get, post } from './http';

export interface ApplianceSummary {
  applianceId: string;
  name: string;
  type: string | null;
  brand: string | null;
  model: string | null;
  dateAcquired: string | null;
  warrantyMonths: number;
  hasPhoto: boolean;
  status: string;
}

export interface TaskSummary {
  taskId: string;
  applianceId: string;
  applianceName: string;
  description: string;
  frequencyDays: number;
  nextDueDate: string;
  priority: 'High' | 'Medium' | 'Low';
  status: string;
}

export interface SessionInfo {
  homeowner: { fullName: string; email: string };
  aiMode: 'stub' | 'live';
}

interface LastResult {
  ok: boolean;
  status: number;
  code: string;
  errorMessage: string;
  fieldErrors: Record<string, string>;
  probableCause: string;
  recommendedStep: string;
  safetyCritical: boolean;
  demoAnswer: boolean;
  nextDueDate: string | null;
  createdId: string;
}

const empty = (): LastResult => ({
  ok: false, status: 0, code: '', errorMessage: '', fieldErrors: {}, probableCause: '', recommendedStep: '',
  safetyCritical: false, demoAnswer: false, nextDueDate: null, createdId: '',
});

let last: LastResult = empty();

function remember(status: number, body: Record<string, any>): boolean {
  last = {
    ok: body.ok === true,
    status,
    code: String(body.code ?? ''),
    errorMessage: String(body.message ?? ''),
    fieldErrors: (body.fieldErrors as Record<string, string>) ?? {},
    probableCause: String(body.probableCause ?? ''),
    recommendedStep: String(body.recommendedStep ?? ''),
    safetyCritical: body.safetyCritical === true,
    demoAnswer: body.demoAnswer === true,
    nextDueDate: (body.nextDueDate as string | null) ?? null,
    createdId: String(body.applianceId ?? body.taskId ?? body.serviceId ?? ''),
  };
  return last.ok;
}

async function call(path: string, body: BodyInit | object): Promise<boolean> {
  const { status, body: json } = await post(path, body);
  return remember(status, json);
}

export const appController = {
  register(details: object): Promise<boolean> {
    return call('/api/register', details);
  },
  login(email: string, password: string): Promise<boolean> {
    return call('/api/login', { email, password });
  },
  logout(_sessionId = ''): Promise<boolean> {
    return call('/api/logout', {});
  },
  addAppliance(_userId: string, details: FormData): Promise<boolean> {
    return call('/api/appliances', details);
  },
  diagnose(_userId: string, details: { applianceId: string; symptom: string }): Promise<boolean> {
    return call('/api/diagnoses', details);
  },
  createSchedule(_userId: string, details: object): Promise<boolean> {
    return call('/api/tasks', details);
  },
  recordService(_userId: string, details: FormData): Promise<boolean> {
    return call('/api/services', details);
  },
  async getAppliances(_userId = ''): Promise<ApplianceSummary[] | null> {
    const { status, body } = await get('/api/appliances');
    return status === 200 ? (body.appliances as ApplianceSummary[]) : null;
  },
  async getTasks(_userId = ''): Promise<TaskSummary[] | null> {
    const { status, body } = await get('/api/tasks');
    return status === 200 ? (body.tasks as TaskSummary[]) : null;
  },
  /** The homeowner of the current session, or null when there is no valid session. */
  async getSessionOwner(notify = true): Promise<SessionInfo | null> {
    const { status, body } = await get('/api/session', notify);
    return status === 200 ? { homeowner: body.homeowner, aiMode: body.aiMode } : null;
  },

  // Getters for the result of the last request.
  getSessionId(): string {
    return ''; // Kept in the HTTP-only cookie: the browser cannot read it.
  },
  getProbableCause(): string {
    return last.probableCause;
  },
  getRecommendedStep(): string {
    return last.recommendedStep;
  },
  getNextDueDate(): string | null {
    return last.nextDueDate;
  },
  getErrorMessage(): string {
    return last.errorMessage;
  },
  getErrorCode(): string {
    return last.code;
  },
  getFieldErrors(): Record<string, string> {
    return { ...last.fieldErrors };
  },
  getSafetyCritical(): boolean {
    return last.safetyCritical;
  },
  isDemoAnswer(): boolean {
    return last.demoAnswer;
  },
  getCreatedId(): string {
    return last.createdId;
  },
  /** Clears every result kept in the browser (used at logout). */
  clear(): void {
    last = empty();
  },
};
