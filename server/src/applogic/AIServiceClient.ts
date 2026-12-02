// AIServiceClient: calls the Python AI diagnosis service (on 127.0.0.1) and reads its reply.
// It sends only the appliance model and the symptom, never personal data. It waits at most 10 seconds.
import { config } from '../config/config';
import { RULES } from '../config/rules';

export class AIServiceUnavailableError extends Error {
  constructor(message = 'AI service unavailable') {
    super(message);
    this.name = 'AIServiceUnavailableError';
  }
}

export class AIServiceClient {
  constructor(
    private readonly baseUrl: string = config.aiServiceUrl,
    private readonly timeoutMs: number = RULES.aiTimeoutSeconds * 1000,
  ) {}

  /** Returns the raw JSON text of the service's reply. Throws AIServiceUnavailableError on failure or timeout. */
  async requestDiagnosis(applianceModel: string, symptom: string): Promise<string> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/diagnose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applianceModel, symptom }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AIServiceUnavailableError();
    }
    // The service answers 502/503 when the provider fails; anything but 200 means "unavailable".
    if (response.status !== 200) throw new AIServiceUnavailableError(`AI service status ${response.status}`);
    try {
      return await response.text();
    } catch {
      throw new AIServiceUnavailableError();
    }
  }

  extractProbableCause(response: string): string {
    const value = parse(response)?.probableCause;
    return typeof value === 'string' ? value.trim() : '';
  }

  extractRecommendedStep(response: string): string {
    const value = parse(response)?.recommendedStep;
    return typeof value === 'string' ? value.trim() : '';
  }

  extractSafetyCritical(response: string): boolean {
    return parse(response)?.safetyCritical === true;
  }
}

function parse(response: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(response);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
