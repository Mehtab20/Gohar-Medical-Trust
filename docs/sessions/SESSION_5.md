# Session 5 — 26 December 2026 — Departments and rooms frontend

## Goal

Move the Departments and Rooms & Beds screens from Convex to the NestJS REST
API with TanStack Query. Keep the current layout, cards, forms and status
badges.

## Status

**Implemented**, **Tested** (unit tests), **Verified** (production build, lint
of the changed files). A run against a live API is **Blocked**: this
environment has no API session, no live database and no Supabase project.

## 1. What changed

| File | Content |
|------|---------|
| `src/lib/api/departments.ts` | Typed calls for `GET/POST /departments`, `PATCH/DELETE /departments/:id`, `GET/POST /rooms`, `PATCH/DELETE /rooms/:id`, `GET /rooms/stats`. Also maps the API rows to the shapes the screens use. |
| `src/lib/validation/departments.ts` | Form checks and payload mappers for a department and for a room. Codes are trimmed and set to upper case, because the API accepts upper case only. |
| `src/pages/admin/departments.tsx` | REST list with inactive rows, create and edit, field and form errors, permission-based buttons, loading, error and empty states. |
| `src/pages/admin/rooms.tsx` | REST room list, bed cards, occupancy statistics from the server, room creation with validation, permission-based actions. |

### Mapping decisions

- The API room enum is `WARD`, `PRIVATE`, `ICU` and so on. The screens use the
  lower case keys and the labels `General Ward`, `ICU` and so on.
- Money arrives as a decimal string (`"1500.00"`). The screen parses it only for
  display. It is never sent as a float to the API.
- The API needs a code and a name for a room. The form keeps the old "Room
  Number" field as the code and adds an optional "Room Name"; an empty name
  becomes the code.
- An edit keeps the current active flag. Before, editing a department always
  sent `isActive: true`, which could reactivate an archived department.
- The screens read permissions from `GET /rbac/me` and share the `["identity"]`
  cache with the Admin Users screen. A caller without `departments.view` sees a
  permission message. A caller without `departments.manage` sees no form and no
  edit button.

No Convex import is left in either file. The query keys are `["departments"]`,
`["rooms"]` and `["rooms", "stats"]`; a successful mutation invalidates them.

## 2. Tests added

| File | Tests |
|------|-------|
| `src/lib/api/departments.test.ts` | 8 |
| `src/lib/validation/departments.test.ts` | 8 |
| **New total** | **16** |

The whole frontend suite is now **33 tests in 5 files**. The new tests cover
the department list query and counts, the create body, the `DELETE` call, the
room list query and enum and money mapping, the stats path, the unknown status
fallback, room type labels, code normalisation, required fields, the bed range,
the 2-decimal rate check and the room name fallback.

## 3. Checks run

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **33 of 33 pass**, 5 files |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter the changed paths | No errors in the changed paths |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs <6 changed files>` | Pass |

Full repository typecheck and the root lint still fail for the older, unchanged
files. That is the same state as Session 4.

## 4. Not verified

- No request reached the API. There is no database, no Supabase project and no
  REST session in this environment.
- The two screens were not viewed in a browser. The Convex `RequireAuth` guard
  still protects `/admin/departments` and `/admin/rooms`.
- The API room code check is unique across all rooms, not per department, so the
  form reports a duplicate code as a form-level error.

## 5. Next actions

1. Owner: create the Supabase project and save the secrets.
2. Run the migrations, the seed and `npm run db:verify` on the real database.
3. Open `/admin/departments` and `/admin/rooms` with a real session and test
   create, edit, duplicate code, and the archive rules.
4. Move the frontend authentication guard to the REST session, then switch the
   next module (patients).
