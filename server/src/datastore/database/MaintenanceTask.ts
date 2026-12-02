// Entity class MaintenanceTask (package Database): data only.
export type Priority = 'High' | 'Medium' | 'Low';

export class MaintenanceTask {
  constructor(
    public readonly taskId: string,
    public readonly applianceId: string,
    public readonly description: string,
    public readonly frequencyDays: number,
    /** Calendar date, ISO 8601 (YYYY-MM-DD). */
    public readonly nextDueDate: string,
    public readonly priority: Priority,
    public readonly status: string,
  ) {}
}
