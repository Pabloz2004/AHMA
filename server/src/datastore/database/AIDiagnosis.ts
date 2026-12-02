// Entity class AIDiagnosis (package Database): data only.
export class AIDiagnosis {
  constructor(
    public readonly diagnosisId: string,
    public readonly applianceId: string,
    public readonly symptom: string,
    public readonly probableCause: string,
    public readonly recommendedStep: string,
    public readonly safetyCritical: boolean,
    public readonly createdAt: Date,
  ) {}
}
