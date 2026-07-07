import {
  UserAccessor,
  type IUserAccessor,
  type UserProfile,
} from '@/lib/accessors/user-accessor';
import { AuthUtility, type IAuthUtility } from '@/lib/utilities/auth-utility';

/**
 * Orchestrates user-related operations: holds the business logic and no
 * data-access details itself. Dependencies are injected, defaulting to the real
 * implementations.
 */
export class UserManager {
  constructor(
    private readonly accessor: IUserAccessor = new UserAccessor(),
    private readonly auth: IAuthUtility = new AuthUtility(),
  ) {}

  /**
   * Resolve the current authenticated user's profile.
   *
   * @returns the profile, or `null` if no user is authenticated.
   */
  async getUserProfile(): Promise<UserProfile | null> {
    const userId = await this.auth.getCurrentUserId();
    if (!userId) return null;
    return this.accessor.getProfile(userId);
  }
}

/** Shared instance wired with the real accessor + auth utility. */
export const userManager = new UserManager();
