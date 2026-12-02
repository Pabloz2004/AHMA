// Entity class Homeowner (package Database): data only.
export class Homeowner {
  constructor(
    public readonly userId: string,
    public readonly fullName: string,
    public readonly email: string,
    public readonly passwordHash: string,
    public readonly twoFactorEnabled: boolean,
    public readonly failedLoginCount: number,
    public readonly lockedUntil: Date | null,
    public readonly lastLoginAt: Date | null,
  ) {}
}
