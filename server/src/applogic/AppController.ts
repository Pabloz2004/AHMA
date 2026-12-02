// AppController: the Facade and a Singleton. It is the only entry point to AppLogic.
// It is the invoker of the Command pattern: each use-case operation creates its command,
// calls execute() and returns the Boolean result. The getters return the result of the
// current request only (per-request storage, see requestContext.ts).
import {
  RepositoryInterface,
  type RepositoryOperations,
} from '../datastore/repos-interface/RepositoryInterface';
import type {
  ApplianceDetails,
  ApplianceSummary,
  DiagnosisDetails,
  RegistrationDetails,
  ScheduleDetails,
  ServiceDetails,
  SessionOwner,
  StoredFile,
  TaskSummary,
} from '../types';
import { AddApplianceCommand } from './AddApplianceCommand';
import { AIServiceClient } from './AIServiceClient';
import { clock } from './clock';
import type { Command } from './Command';
import { CreateScheduleCommand } from './CreateScheduleCommand';
import { DiagnoseCommand } from './DiagnoseCommand';
import { LoginCommand } from './LoginCommand';
import { LogoutCommand } from './LogoutCommand';
import { RecordServiceCommand } from './RecordServiceCommand';
import { RegisterCommand } from './RegisterCommand';
import { currentResult, type ErrorCode } from './requestContext';

export class AppController {
  private static instance: AppController | null = null;

  private readonly repository: RepositoryOperations;
  private readonly aiClient: AIServiceClient;

  private constructor(repository: RepositoryOperations, aiClient: AIServiceClient) {
    this.repository = repository;
    this.aiClient = aiClient;
  }

  static getInstance(): AppController {
    if (!AppController.instance) {
      AppController.instance = new AppController(new RepositoryInterface(), new AIServiceClient());
    }
    return AppController.instance;
  }

  /** For tests only: replaces the single instance with one that uses the given repository and AI client. */
  static resetForTesting(repository?: RepositoryOperations, aiClient?: AIServiceClient): AppController {
    AppController.instance = new AppController(repository ?? new RepositoryInterface(), aiClient ?? new AIServiceClient());
    return AppController.instance;
  }

  // ---------- One operation for each use case ----------

  /** AHMA-01 Register Personal Account. */
  async register(details: RegistrationDetails): Promise<boolean> {
    return this.run(new RegisterCommand(details, this.repository));
  }

  /** AHMA-02 Log In. On success getSessionId() returns the new session. */
  async login(email: unknown, password: unknown): Promise<boolean> {
    const command = new LoginCommand(email, password, this.repository);
    const ok = await this.run(command);
    currentResult().sessionId = command.getSessionId();
    return ok;
  }

  /** AHMA-03 Log Out. */
  async logout(sessionId: string): Promise<boolean> {
    return this.run(new LogoutCommand(sessionId, this.repository));
  }

  /** AHMA-04 Add Appliance. */
  async addAppliance(userId: string, details: ApplianceDetails): Promise<boolean> {
    const command = new AddApplianceCommand(userId, details, this.repository);
    const ok = await this.run(command);
    currentResult().createdId = command.getApplianceId();
    return ok;
  }

  /** AHMA-05 Diagnose Appliance Malfunction. */
  async diagnose(userId: string, details: DiagnosisDetails): Promise<boolean> {
    const command = new DiagnoseCommand(userId, details, this.repository, this.aiClient);
    const ok = await this.run(command);
    const result = currentResult();
    result.probableCause = command.getProbableCause();
    result.recommendedStep = command.getRecommendedStep();
    result.safetyCritical = command.getSafetyCritical();
    return ok;
  }

  /** AHMA-06 Create Maintenance Schedule. */
  async createSchedule(userId: string, details: ScheduleDetails): Promise<boolean> {
    const command = new CreateScheduleCommand(userId, details, this.repository);
    const ok = await this.run(command);
    const result = currentResult();
    result.createdId = command.getTaskId();
    result.nextDueDate = command.getNextDueDate();
    return ok;
  }

  /** AHMA-07 Record Completed Service. */
  async recordService(userId: string, details: ServiceDetails): Promise<boolean> {
    const command = new RecordServiceCommand(userId, details, this.repository);
    const ok = await this.run(command);
    const result = currentResult();
    result.createdId = command.getServiceId();
    result.nextDueDate = command.getNextDueDate();
    return ok;
  }

  // ---------- Read-only queries (call RepositoryInterface directly) ----------

  async getAppliances(userId: string): Promise<ApplianceSummary[]> {
    return this.repository.findAppliancesByUser(userId);
  }

  async getTasks(userId: string): Promise<TaskSummary[]> {
    return this.repository.findTasksByUser(userId);
  }

  /** Supporting query: the homeowner of an active session, or null when it has expired or ended. */
  async getSessionOwner(sessionId: string): Promise<SessionOwner | null> {
    return this.repository.findSessionOwner(sessionId, clock.now());
  }

  /** Supporting query: a stored photo or attachment of this homeowner, or null (also for someone else's). */
  async getFile(userId: string, fileUrl: string): Promise<StoredFile | null> {
    return this.repository.findStoredFile(userId, fileUrl);
  }

  // ---------- Getters for the result of the current request ----------

  getSessionId(): string {
    return currentResult().sessionId;
  }

  getProbableCause(): string {
    return currentResult().probableCause;
  }

  getRecommendedStep(): string {
    return currentResult().recommendedStep;
  }

  getNextDueDate(): string | null {
    return currentResult().nextDueDate;
  }

  getErrorMessage(): string {
    return currentResult().errorMessage;
  }

  /** Supporting getters. */
  getSafetyCritical(): boolean {
    return currentResult().safetyCritical;
  }

  getCreatedId(): string {
    return currentResult().createdId;
  }

  getErrorCode(): ErrorCode | null {
    return currentResult().errorCode;
  }

  getFieldErrors(): Record<string, string> {
    return { ...currentResult().fieldErrors };
  }

  private async run(command: Command): Promise<boolean> {
    const ok = await command.execute();
    const result = currentResult();
    result.errorMessage = ok ? '' : command.getErrorMessage();
    result.errorCode = ok ? null : command.getErrorCode();
    result.fieldErrors = ok ? {} : command.getFieldErrors();
    return ok;
  }
}
