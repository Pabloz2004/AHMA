// Entity class ServiceRecord (package Database): data only.
export type PerformedBy = 'Self' | 'Service Provider';

export class ServiceRecord {
  constructor(
    public readonly serviceId: string,
    /** Empty (null) for a repair that is not a scheduled task. */
    public readonly taskId: string | null,
    public readonly applianceId: string,
    /** Calendar date, ISO 8601 (YYYY-MM-DD). */
    public readonly completionDate: string,
    public readonly performedBy: PerformedBy,
    public readonly providerName: string | null,
    /** US dollars with two decimals, as text (for example "45.00"). */
    public readonly cost: string | null,
    public readonly notes: string | null,
    public readonly attachmentUrl: string | null,
  ) {}
}
