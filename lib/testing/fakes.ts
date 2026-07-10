import { vi } from 'vitest';
import type { IAuthUtility } from '@/lib/utilities/auth-utility';
import type { IUserAccessor, UserProfile } from '@/lib/accessors/user-accessor';
import type {
  GuessResult,
  IPuzzleAccessor,
  Puzzle,
} from '@/lib/accessors/puzzle-accessor';
import type { GameState } from '@/lib/managers/game-manager';
import type { IWordAccessor } from '@/lib/accessors/word-accessor';
import type { ChatMessage, IChatAccessor } from '@/lib/accessors/chat-accessor';

/**
 * Shared unit-test fakes: service-mock factories and bogus data builders. Import
 * these from `*.test.ts` files so manager/hook tests inject consistent fakes
 * instead of hand-rolling them. (For real-Supabase integration tests, see
 * `supabase-test.ts` instead.)
 */

/** A fake auth utility with every method stubbed. Override per test. */
export function fakeAuthUtility(
  overrides: Partial<IAuthUtility> = {},
): IAuthUtility {
  return {
    getCurrentUserId: vi.fn().mockResolvedValue(null),
    signInWithPassword: vi.fn().mockResolvedValue(undefined),
    signUp: vi.fn().mockResolvedValue(undefined),
    resetPasswordForEmail: vi.fn().mockResolvedValue(undefined),
    updatePassword: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** A fake user accessor. Override per test. */
export function fakeUserAccessor(
  overrides: Partial<IUserAccessor> = {},
): IUserAccessor {
  return {
    getProfile: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

/** Build a bogus user profile for tests. */
export function fakeUserProfile(
  overrides: Partial<UserProfile> = {},
): UserProfile {
  return { id: 'user-1', nickname: 'jsmith', can_chat: false, ...overrides };
}

/** A fake chat accessor. Override per test. */
export function fakeChatAccessor(
  overrides: Partial<IChatAccessor> = {},
): IChatAccessor {
  return {
    getRecentMessages: vi.fn().mockResolvedValue([]),
    sendMessage: vi.fn().mockResolvedValue(undefined),
    subscribeToNewMessages: vi.fn().mockReturnValue(() => {}),
    ...overrides,
  };
}

/** Build a bogus chat message for tests. */
export function fakeChatMessage(
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id: 'msg-1',
    user_id: 'user-1',
    nickname: 'jsmith',
    content: 'hello',
    created_at: '2026-07-10T12:00:00Z',
    ...overrides,
  };
}

/** A fake puzzle accessor. Override per test. */
export function fakePuzzleAccessor(
  overrides: Partial<IPuzzleAccessor> = {},
): IPuzzleAccessor {
  return {
    getDailyPuzzle: vi.fn().mockResolvedValue(fakePuzzle()),
    getRandomPuzzle: vi
      .fn()
      .mockResolvedValue(fakePuzzle({ id: 'random:7', mode: 'random' })),
    scoreGuess: vi.fn().mockResolvedValue(fakeGuess()),
    getHint: vi.fn().mockResolvedValue(fakeGuess({ word: 'hint', rank: 25 })),
    revealSecret: vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'secret', rank: 1 })),
    getClosestWords: vi
      .fn()
      .mockResolvedValue([
        fakeGuess({ word: 'secret', rank: 1 }),
        fakeGuess({ word: 'hint', rank: 2 }),
      ]),
    ...overrides,
  };
}

/** Build a bogus puzzle for tests. */
export function fakePuzzle(overrides: Partial<Puzzle> = {}): Puzzle {
  return {
    id: 'daily:2026-07-09',
    mode: 'daily',
    number: 9,
    totalWords: 30_000,
    ...overrides,
  };
}

/** Build a bogus scored guess for tests. */
export function fakeGuess(overrides: Partial<GuessResult> = {}): GuessResult {
  return { word: 'meadow', rank: 120, ...overrides };
}

/** Build a bogus game state for tests. */
export function fakeGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    puzzle: fakePuzzle(),
    guesses: [],
    lastGuess: null,
    hintsUsed: 0,
    gaveUp: false,
    ...overrides,
  };
}

/** A fake server-side word accessor. Override per test. */
export function fakeWordAccessor(
  overrides: Partial<IWordAccessor> = {},
): IWordAccessor {
  return {
    getDailyPuzzleDate: vi.fn().mockResolvedValue('2026-07-09'),
    countScorableWords: vi.fn().mockResolvedValue(34_631),
    getSecret: vi.fn().mockResolvedValue('lemon'),
    scoreGuess: vi.fn().mockResolvedValue(fakeGuess()),
    getWordAtRank: vi.fn().mockResolvedValue('citrus'),
    getTopWords: vi.fn().mockResolvedValue([
      { word: 'lemon', rank: 1 },
      { word: 'lime', rank: 2 },
      { word: 'citrus', rank: 3 },
    ]),
    ...overrides,
  };
}
