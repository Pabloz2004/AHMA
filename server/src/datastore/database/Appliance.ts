// Entity class Appliance (package Database): data only.
export class Appliance {
  constructor(
    public readonly applianceId: string,
    public readonly userId: string,
    public readonly name: string,
    public readonly type: string | null,
    public readonly brand: string | null,
    public readonly model: string | null,
    /** Calendar date, ISO 8601 (YYYY-MM-DD). */
    public readonly dateAcquired: string | null,
    public readonly warrantyMonths: number,
    public readonly photoUrl: string | null,
    public readonly status: string,
  ) {}
}
