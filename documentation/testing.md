# Testing

Three layers, each with its own runner and its own job:

| Layer | Files | Runner | Touches | When it runs |
| --- | --- | --- | --- | --- |
| **Unit / component** | `*.test.ts(x)` | Vitest (jsdom) | Nothing real — Supabase is mocked/injected | `pnpm run test:unit` |
| **Integration** | `*.integration.test.ts` | Vitest (jsdom) | **Real local Supabase (Docker)** | `pnpm run test:integration` |
| **E2E + a11y** | `e2e/**` | Playwright | Full app + local Supabase | `pnpm run test:e2e` |

Per the layered architecture (see `CLAUDE.md`), **managers and utilities** are fully unit-tested
with fakes. **Accessors** are exempt from unit tests (a mock-only test just asserts the mock) —
when an accessor is worth testing, it's worth testing *for real*, which is what integration tests
are for.

**Auth flows** follow the same pattern: `auth-manager` and `error-utility` are unit-tested with
shared fakes from `lib/testing/fakes.ts`; `components/login-form.test.tsx` shows how to test a
client auth component by mocking the manager and letting the real `use-auth` hook run; and `e2e/auth.spec.ts` exercises the
real sign-up → middleware-protected-route → login path end-to-end (this is what catches a broken
middleware — a mock never would). That flow runs on **Chromium only** (WebKit's autofill clears
synthetic form fills, making it flaky); WebKit rendering/a11y of the auth pages stays covered by
`a11y.spec.ts`.

## Integration tests

These exercise an accessor (or a migration's behavior) against the actual Postgres schema, the
actual signup trigger, and — most importantly — the **actual RLS policies**. That's coverage no
mock or `tsc` can give you: a wrong `using` / `with check` clause is a silent data leak.

### Running them

```bash
pnpm run db:start          # or `pnpm run setup` — the local Docker stack must be up
pnpm run test:integration
# target one file:
pnpm run test:integration -- lib/accessors/user-accessor.integration.test.ts
```

`scripts/test-integration.mjs` checks Docker is up, reads the local URL + publishable +
service-role keys from `supabase status`, and launches Vitest with them. You never edit
`.env.local` for this — credentials are sourced at runtime.

### Safety model (why this can't nuke a real database)

Integration tests use the **service-role key**, which bypasses RLS and can delete any row. That's
fine for a throwaway local DB and unacceptable anywhere else, so:

- The runner **refuses to start unless the API URL host is `127.0.0.1` / `localhost`**.
- `lib/testing/supabase-test.ts`'s `adminClient()` re-checks the same guard before handing back a
  service-role client (defense in depth).
- The project is never `link`ed to a hosted project, and no command uses `--linked` / `--db-url`.
  All `supabase` CLI use here is local-Docker-only. (The dangerous move — `supabase db reset
  --linked` against prod — is simply never invoked.)

### Writing one — the RLS pattern

The client under test is the **anon/publishable** client, so `auth.uid()` must be populated for
owner-scoped policies to match. Sign a user in first (jsdom stores the session in
`document.cookie`, which the accessor's own client reads), then assert **both directions**:

```ts
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';

const admin = adminClient();                       // service-role, for setup/teardown only
const alice = await createTestUser(admin, { first_name: 'Alice', last_name: 'Adams' });
const bob = await createTestUser(admin, { first_name: 'Bob', last_name: 'Baker' });

const supabase = createClient();                   // anon client (the real app client)
await supabase.auth.signInWithPassword({ email: alice.email, password: alice.password });

expect(await new UserAccessor().getProfile(alice.id)).not.toBeNull(); // owner CAN read
expect(await new UserAccessor().getProfile(bob.id)).toBeNull();       // others: RLS filters to null
// anon (never signed in) is denied at the privilege layer, not merely filtered:
// await expect(new UserAccessor().getProfile(id)).rejects.toThrow(/permission denied/i);
```

`createTestUser` goes through the admin API, so the `handle_new_user` trigger fires and the
profile row exists. Tests clean up the users they create (`afterAll`), so local runs don't need a
DB reset between them; emails are unique per call to avoid collisions.

See `lib/accessors/user-accessor.integration.test.ts` for a complete example.

## Edge Function tests

Functions don't get their own runner — they slot into the existing layers:

- **Unit**: a function's business logic lives in `supabase/functions/_shared/` as
  runtime-agnostic modules, so ordinary Vitest `*.test.ts` files sit right next to them and run
  in `pnpm run test:unit` (see `_shared/greeting.test.ts`). This is the payoff of the "thin
  `index.ts`" rule — the Deno entrypoint has nothing left worth unit-testing.
- **Integration**: the function is tested as a **black box over HTTP** from
  `supabase/functions-tests/*.integration.test.ts` (Node/Vitest, via
  `supabase.functions.invoke(...)`). `scripts/test-integration.mjs` starts
  `supabase functions serve` for the run (and tears it down after) — `supabase start` alone does
  **not** serve functions. Assert what carries risk: JWT verification rejects anonymous callers,
  DB reads inside the function honor the *caller's* RLS, and the response parses against the
  shared DTO (the schema parse is the contract test). See
  `supabase/functions-tests/hello-user.integration.test.ts`.

Why that directory: `supabase/functions/` is Deno's toolchain (its LSP would reject Vitest
imports) and `supabase/tests/` is reserved by the CLI for pgTAP — `functions-tests/` keeps the
Node-run tests out of both. We deliberately skip Deno's own test runner (`deno test`): it would
be a third runner testing the same HTTP black box through mocks instead of the real stack.

## The migration → test gate

**A migration that adds testable behavior must ship with an integration test.** This is enforced
in two layers:

1. **AI/human review (the real gate).** The `supabase-migration` skill and `CLAUDE.md` instruct
   reviewers to treat a migration that adds RLS policies, a trigger, a function, or a constraint
   *without* an accompanying `*.integration.test.ts` as a review finding. This is judgment-based —
   not guaranteed, but it understands *whether* a test is warranted (a nullable-column add isn't).
2. **CI backstop (coarse, deterministic).** `scripts/check-migration-tests.mjs` runs in CI and
   warns when a diff changes `supabase/migrations/**` but no `*.integration.test.ts`. It's
   intentionally dumb — it can't tell if a test is *needed*, only that none was added — so it warns
   rather than blocks. Run `node scripts/check-migration-tests.mjs --strict` to make it fail
   instead.
