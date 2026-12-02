// Data shapes passed between the API, AppLogic and the DataStore.
// "Details" objects come from the client and are untrusted until a Command validates them.

/** A file received in a request (photo or attachment), kept in memory until it is validated. */
export interface UploadedFile {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  size: number;
}

/** Raw input of AHMA-01. */
export interface RegistrationDetails {
  fullName?: unknown;
  email?: unknown;
  password?: unknown;
  passwordConfirm?: unknown;
  twoFactorEnabled?: unknown;
  termsAccepted?: unknown;
}

/** Raw input of AHMA-04. */
export interface ApplianceDetails {
  name?: unknown;
  type?: unknown;
  brand?: unknown;
  model?: unknown;
  dateAcquired?: unknown;
  warrantyMonths?: unknown;
  image?: UploadedFile | null;
  timeZone?: unknown;
}

/** Raw input of AHMA-05. */
export interface DiagnosisDetails {
  applianceId?: unknown;
  symptom?: unknown;
}

/** Raw input of AHMA-06. */
export interface ScheduleDetails {
  applianceId?: unknown;
  description?: unknown;
  frequencyDays?: unknown;
  firstDueDate?: unknown;
  priority?: unknown;
  timeZone?: unknown;
}

/** Raw input of AHMA-07. A task service has a taskId; a repair (A.2) has an applianceId and no taskId. */
export interface ServiceDetails {
  taskId?: unknown;
  applianceId?: unknown;
  completionDate?: unknown;
  performedBy?: unknown;
  providerName?: unknown;
  cost?: unknown;
  notes?: unknown;
  attachment?: UploadedFile | null;
  timeZone?: unknown;
}

export interface NewHomeowner {
  fullName: string;
  email: string;
  passwordHash: string;
  twoFactorEnabled: boolean;
}

export interface NewAppliance {
  name: string;
  type: string | null;
  brand: string | null;
  model: string | null;
  dateAcquired: string | null;
  warrantyMonths: number;
  photoUrl: string | null;
}

export interface NewDiagnosis {
  applianceId: string;
  symptom: string;
  probableCause: string;
  recommendedStep: string;
  safetyCritical: boolean;
}

export interface NewTask {
  applianceId: string;
  description: string;
  frequencyDays: number;
  nextDueDate: string;
  priority: 'High' | 'Medium' | 'Low';
}

export interface NewServiceRecord {
  taskId: string | null;
  applianceId: string;
  completionDate: string;
  performedBy: 'Self' | 'Service Provider';
  providerName: string | null;
  cost: string | null;
  notes: string | null;
  attachmentUrl: string | null;
}

/** What the AI service needs to know about an appliance (never personal data). */
export interface ApplianceModelInfo {
  model: string;
  type: string;
  name: string;
}

/** One row of the homeowner's appliance list. */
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

/** One row of the Maintenance Schedule list. */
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

export interface StoredFile {
  data: Buffer;
  contentType: string;
}

/** The homeowner shown in the header (no password data). */
export interface SessionOwner {
  userId: string;
  fullName: string;
  email: string;
}
