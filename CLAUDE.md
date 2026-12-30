# AI Proposal Application (Koya Talent)

@AGENTS.md

## Rules

1. `PLAN.md` is the spec. If code, a request or another document disagrees with it, say so before going further. Reference documents are in `docs/`.
2. Build one step at a time from `BUILD_STEPS.md`. Do not start the next step until asked.
3. Check the current official docs before using any library or API. Do not rely on memory for signatures, model IDs or configuration.
4. Secrets stay server-side and out of Git. Real values live only in `.env.local` and in Vercel. Never prefix a secret with `NEXT_PUBLIC_`, log it, or ask for it in chat.
5. Validate all input on the server, even when the browser has already checked it.
6. Never report success when an operation failed. This applies to the app's messages, status changes and logs, and to your own reports.
7. Run lint, type check and tests before saying a step is done, and report the real results.

## Commands

- `npm run dev`: local server
- `npm run lint`, `npm run typecheck`, `npm test`: required before a step is done
- `npm run build`: production build
- `npm run check:supabase`, `check:claude`, `check:gmail`: throwaway live checks of each service, using `.env.local`

## Environment variables

- Server code reads variables through `getEnv()` in `lib/env.ts`, not `process.env`.
- Browser code must write out `process.env.NEXT_PUBLIC_...` in full, because Next.js does not inline dynamic lookups.
- A new variable goes in `lib/env-schema.ts`, `.env.example` and Vercel.
