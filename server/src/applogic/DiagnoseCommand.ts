// DiagnoseCommand: AHMA-05 Diagnose Appliance Malfunction. Asks AIServiceClient for the diagnosis
// and keeps probableCause and recommendedStep.
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { DiagnosisDetails } from '../types';
import type { AIServiceClient } from './AIServiceClient';
import { Command, length, text } from './Command';

export class DiagnoseCommand extends Command {
  private readonly userId: string;
  private readonly details: DiagnosisDetails;
  private readonly aiClient: AIServiceClient;
  private probableCause = '';
  private recommendedStep = '';
  private safetyCritical = false;

  constructor(userId: string, details: DiagnosisDetails, repository: RepositoryOperations, aiClient: AIServiceClient) {
    super(repository);
    this.userId = userId;
    this.details = details ?? {};
    this.aiClient = aiClient;
  }

  getProbableCause(): string {
    return this.probableCause;
  }

  getRecommendedStep(): string {
    return this.recommendedStep;
  }

  /** Supporting operation: whether the diagnosis is safety-critical (A.2). */
  getSafetyCritical(): boolean {
    return this.safetyCritical;
  }

  async execute(): Promise<boolean> {
    const applianceId = text(this.details.applianceId);
    const symptom = text(this.details.symptom);
    const errors: Record<string, string> = {};
    if (applianceId === '') errors.applianceId = MSG.diagnose.applianceRequired;
    if (!this.validateSymptom(symptom)) {
      errors.symptom = symptom === '' ? MSG.diagnose.symptomRequired : MSG.diagnose.symptomTooLong;
    }
    if (Object.keys(errors).length > 0) return this.fail('INVALID_INPUT', Object.values(errors)[0], errors);

    let applianceModel: string;
    try {
      // MC-04: only the homeowner's own appliance. Another homeowner's appliance is "not found".
      const info = (await this.repository.isApplianceOwner(this.userId, applianceId))
        ? await this.repository.findApplianceModel(applianceId)
        : null;
      if (!info) return this.fail('NOT_FOUND', MSG.app.notFound, { applianceId: MSG.app.notFound });
      // Step 3: the model, or the type and name when there is no model. Never personal data.
      applianceModel = info.model.trim() !== '' ? info.model.trim() : `${info.type} ${info.name}`.trim();
    } catch {
      return this.fail('SERVER_ERROR', MSG.diagnose.serverError, {});
    }

    let response: string;
    try {
      response = await this.aiClient.requestDiagnosis(applianceModel, symptom);
    } catch {
      // E.2: unavailable or no answer within 10 seconds (AIServiceUnavailableError). Nothing is stored.
      return this.fail('AI_UNAVAILABLE', MSG.diagnose.unavailable, {});
    }

    // E.3: no probable cause (or a reply that cannot be read). Nothing is stored.
    const probableCause = this.aiClient.extractProbableCause(response);
    if (probableCause === '') return this.fail('NO_DIAGNOSIS', MSG.diagnose.noDiagnosis, {});
    const safetyCritical = this.aiClient.extractSafetyCritical(response);
    let recommendedStep = this.aiClient.extractRecommendedStep(response);
    // A.2: a safety-critical diagnosis also recommends a qualified professional.
    if (safetyCritical) recommendedStep = recommendedStep ? `${recommendedStep} ${MSG.diagnose.professional}` : MSG.diagnose.professional;

    try {
      await this.repository.saveDiagnosis({ applianceId, symptom, probableCause, recommendedStep, safetyCritical });
    } catch {
      return this.fail('SERVER_ERROR', MSG.diagnose.serverError, {});
    }
    this.probableCause = probableCause;
    this.recommendedStep = recommendedStep;
    this.safetyCritical = safetyCritical;
    return true;
  }

  /** E.1: the symptom is required; at most 1,000 characters. */
  private validateSymptom(symptom: string): boolean {
    return length(symptom) >= RULES.symptom.min && length(symptom) <= RULES.symptom.max && !symptom.includes('\u0000');
  }
}
