# Session 6 — REST session and sign-in

Date: 26 December 2026
Branch: `freebuff/49d265f6a59de753ae3c5976`

## 1. Goal

Move the frontend authentication off Convex and onto the REST session, so every
screen that uses the REST API shares one real session.

## 2. What changed

| File | Change |
|------|--------|
| `src/lib/api/auth.ts` | New. `signIn` calls Supabase Auth with the email and password, then sends the token pair to `POST /auth/session`. `signOut` calls `DELETE /auth/session`. `refreshSession` calls `POST /auth/refresh`. `isSignInConfigured` checks the two Vite settings. Error texts are short and made for hospital staff. |
| `src/providers/auth-provider.tsx` | The session now comes from `GET /rbac/me` through TanStack Query, not from Convex. The provider gives `identity`, `isAuthenticated`, `isLoading`, `signOut` and `refresh`. A 401 means "no session". |
| `src/pages/auth/index.tsx` | Real sign-in form. Field check, loading state, error box, and a clear notice when the site has no Supabase settings. The redirect after sign-in now runs in an effect, not during render. |
| `src/hooks/use-identity.ts` | New. Reads the REST identity for the layout. |
| `src/components/layout/sidebar.tsx` | Navigation is filtered by API permissions, not by a client role table. New roles (`ward_warden`, `inventory_manager`) now see the right items. |
| `src/components/layout/topbar.tsx` | Shows the REST account name and role. Adds a sign-out button. |
| `src/pages/dashboard/index.tsx` | Quick actions and the activity card use API permissions. The account name still comes from Convex until that module moves. |
| `src/lib/permissions.ts` | Adds `canUse` and `canViewModule`. The old role table stays for screens that still use Convex. |
| `src/lib/api/auth.test.ts` | 4 tests: missing settings, no request when not configured, sign-out method, error mapping. |
| `src/vite-env.d.ts`, `.env.example` | The two Supabase settings are typed and documented. |

The sign-in flow keeps tokens out of browser storage. Supabase returns the token
pair to one function call, and that call sends the pair straight to the API. The
API holds the tokens in HTTP-only cookies.

## 3. Checks run

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **37 of 37 pass**, 6 files (4 new) |
| Production build | `npm run build` | Pass (`dist/assets/index-GGZOZq_E.js` 864.29 kB) |
| Typecheck of changed files | `npx tsc --noEmit` then filter the changed paths | No errors |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs <10 files>` | Pass |

## 4. What I saw in the browser

- `/auth` shows the form, the amber notice "This site has no sign-in settings
  yet", and a disabled Sign In button. This is correct: the sandbox has no
  Supabase settings.
- `/admin/users` with no session redirects to
  `/auth?returnTo=%2Fadmin%2Fusers`. The browser sent `GET /api/v1/rbac/me`
  before the redirect. The proxy answered 500 because no API runs in this
  sandbox. With the API up, the answer is 401 and the result is the same.

## 5. Not verified

- No successful sign-in. There is no Supabase project, no API process and no
  database here, so the token exchange and the cookie round trip did not run.
- The automatic cookie refresh is not wired. The access cookie lives one hour;
  `refreshSession` exists but nothing calls it yet.
- Screens that still use Convex (patients, lab, billing, and others) keep their
  own Convex session. Until those modules move, a REST sign-in alone does not
  fill those screens.

## 6. Next actions

1. Owner: create the Supabase project, save `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` for the site, and the API secrets.
2. Test a real sign-in, sign-out, and a page reload with a session.
3. Add the cookie refresh call near expiry, and clear the session on a 401.
4. Switch the patients module to the REST API.
