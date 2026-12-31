# Session 17 — Convex elimination, public website, marketing CMS

## Verified
- `npm run build` passes (frontend).
- `cd apps/api && npx nest build` passes.
- `cd apps/api && npx jest --runInBand`: 11 suites, 75 tests pass.
- `npx prisma migrate deploy`: `20261230220000_marketing_cms` applied; RLS policies present on `cms_pages`, `news_articles`, `campaigns`, `leads`.
- API smoke: `GET /api/v1/public/site` → 200; `POST /api/v1/public/contact` → 201 `{received:true, reference}`; protected marketing and clinical read endpoints → 401 without session.
- Source search for `convex` in `src/`, `apps/api/src`, config: only a comment in `patients.service.spec.ts` (`legacyConvexId`). No active import.

## Implemented
- Public hospital website (`/`, `/site`): published CMS pages, published news/health articles, active departments, doctors, contact form.
- Marketing workspace (`/marketing`): overview counters, CMS pages, articles, campaigns, leads; publish requires `marketing.publish`; leads require `marketing.leads`; all writes audited.
- `marketing` role with only marketing permissions (no clinical permissions). RLS blocks marketing users from clinical tables via existing RLS.
- Patient chart Medical and Billing tabs now use REST endpoints.

## Not verified / blocked
- Signed-in browser walkthroughs (user must sign in in Freebuff Browser panel).
- Patient portal: BLOCKED — no patient authentication accounts or patient identity link exist. Requires Supabase patient onboarding and patient-scoped RLS policies.
- Media library, content scheduling/approval stages, conversion analytics: NOT STARTED.
