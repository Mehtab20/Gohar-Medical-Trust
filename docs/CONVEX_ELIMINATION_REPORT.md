# Convex elimination report

Date: 2026-12-30

## Result: VERIFIED COMPLETE for active application code

| Area | Before | Now |
| --- | --- | --- |
| `src/main.tsx` | `ConvexProvider` + `ConvexReactClient` | Removed; TanStack Query + REST only |
| `src/hooks/use-current-user.ts` | Convex query | REST `useIdentity()` |
| Patient chart | Convex medical records query | REST medical records + billing tabs |
| `vite.config.ts` | `@convex` alias | Removed |
| `package.json` | `convex`, `convex-helpers` | Removed; lockfile updated |
| `.env.example` | `VITE_CONVEX_URL` | Removed |
| Frontend pages | Convex hooks | REST API + TanStack Query (appointments, medical records, lab, radiology, pharmacy, billing, inventory, staff, HR, reports, marketing) |

## Legacy data
The `convex/` directory remains in the repository as a read-only archive of the old schema/functions. No application code imports it and its packages are uninstalled. Legacy Convex deployment data has not been deleted: owner confirmation and data migration verification are required before deleting anything.

## Verification commands
- Source search: no `convex` imports in `src/`, `apps/api/src`, Vite config, package.json or env example.
- `npm run build`: pass.
- `npx nest build`: pass.
