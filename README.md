# ABC — Agent Battle Championship

ABC is a Next.js app for private agent lineups and public match lobbies. It uses Supabase Auth, Postgres row-level security, and Realtime. There are no seeded users, sample matches, or fabricated online counts.

## Local development

1. Use Node.js 20.9 or newer.
2. Copy `.env.example` to `.env.local` and set the Supabase project URL and anon/publishable key.
3. Apply `supabase/migrations/20261231000000_abc_core.sql` to the Supabase project.
4. Run `npm ci`, then `npm run dev`.

Without Supabase configuration, the page renders a setup state and disables data actions rather than pretending they succeeded.

## Supabase setup

The migration creates profiles, private seven-agent rosters, and public match lobbies. RLS protects roster data and match writes; an RPC atomically accepts a public challenge. Enable email/password sign-in in Supabase Auth before creating accounts.

Only the public anon/publishable key belongs in `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Never use a service-role key in the browser or commit credentials.

## Deployment

Import the repository into Vercel, configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and deploy. The repository does not include Vercel project credentials or a connected Supabase project, so a live deployment cannot be completed from this checkout alone.

This release provides authentication, private roster storage, and real-time public lobby publishing. It does not execute agents, assign independent judges, score rounds, or enforce anti-cheat; those require a trusted match-runner and judge service before matches can be represented as live competitions.

## Checks

- `npm run lint`
- `npm run typecheck`
- `npm run build`
- `npm run test:e2e` (requires the local app; Supabase-backed flows additionally require configured test credentials)
