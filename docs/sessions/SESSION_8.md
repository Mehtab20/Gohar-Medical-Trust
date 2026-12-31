# Session 8 — Patient screens on the REST API

Date: 27 December 2026
Branch: `freebuff/49d265f6a59de753ae3c5976`

## 1. Goal

Switch the patient screens from Convex to the patients REST API built in
Session 7. Keep the design and the routing as they are.

## 2. What changed

| File | Change |
|------|--------|
| `src/lib/api/patients.ts` | New. List, one patient, create, update, status change and archive. `mapPatient` turns the API row into the shape the screens use: lower-case gender and status, `YYYY-MM-DD` birth date, nested address and emergency contact. |
| `src/lib/validation/patients.ts` | New. Field checks for the form (names, birth date, future date, phone, email, half-filled emergency contact) and `toPatientInput`, which builds the REST payload and leaves out empty optional fields. |
| `src/pages/patients/index.tsx` | REST list with search, four status filters, pagination, permission gating, loading, error and empty states. |
| `src/pages/patients/new.tsx` | REST create. The browser reads the new medical record number from the API answer. |
| `src/pages/patients/edit.tsx` | REST read and update, with cache refresh of the list and the record. |
| `src/pages/patients/[patientId]/index.tsx` | REST patient. Edit, status change and archive actions follow the API permissions. The Admission and Medical History tabs read the old Convex row through `legacyConvexId`. A patient made in the new system shows a short notice instead. |
| `src/components/forms/patient-form.tsx` | New `formError` prop for one message for the whole form. |
| `apps/api/src/modules/patients/patients.service.ts` | Returns `legacyConvexId`, so the old tabs can find their row. |
| Tests | `src/lib/api/patients.test.ts` (6), `src/lib/validation/patients.test.ts` (9). |

## 3. Checks run

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **56 of 56 pass**, 8 files (15 new) |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter the changed paths | No errors |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs <9 files>` | Pass |
| API typecheck | `cd apps/api && npm run typecheck` | Pass |
| API patient tests | `npx jest src/modules/patients` | 17 of 17 pass |

## 4. Not verified

- No live API and no database, so no patient list, create, edit or archive ran
  against a server. The screens were not viewed in a browser with data.
- The Admission and Medical History tabs still use Convex. A patient created in
  the new system has no row there and shows a notice.
- The appointments and billing tabs have no REST endpoint yet.
- `src/pages/patients/admit.tsx` still uses Convex. It moves with the ADT
  module.
- Full repository typecheck still fails on older unchanged files.

## 5. Next actions

1. Run the screens against the live API: list, search, register, edit, status,
   archive.
2. Move `admit.tsx` with the ADT module.
3. Build the appointments API next.
