// Entity class Session (package Database): data only.
export type SessionState = 'active' | 'ended';

export class Session {
  constructor(
    public readonly sessionId: string,
    public readonly userId: string,
    public readonly createdAt: Date,
    public readonly expiresAt: Date,
    public readonly state: SessionState,
  ) {}
}
