# Stripe rollback (Module 7, Phase C) — inventory and plan

## 1. Inventory

### a. Edge functions
None. Stripe never had an edge function or a `supabase/config.toml` entry; the sync ran as a TanStack server function (see c).

### b. Database objects (from migration 20261202151057, Phase C section)
| Object | Status | Rows / data |
|---|---|---|
| table `stripe_sync_state` (+ index, owner RLS policy, grants) | Stripe-only — drop | 0 rows |
| table `stripe_customers` (+ 2 indexes, policy) | Stripe-only — drop | 0 rows |
| table `stripe_charges` (+ index, policy) | Stripe-only — drop | 0 rows |
| `projects.start_date_source` (manual/stripe) | Stripe-only — drop | 4 projects say "manual", 0 say "stripe". Losing it loses only that label; `start_date` values stay. |
| `projects.stripe_suggestion_excluded` | Stripe-only — drop | 0 flagged |
| `projects.stripe_exception_reason` | Stripe-only — drop | 0 set |
| trigger `projects_track_start_source` + `private.track_project_start_source()` | Stripe-only — drop | — |
| RPCs `set_stripe_customer_client`, `project_start_suggestions`, `accept_start_suggestion`, `set_project_start_exception` | Stripe-only — drop | — |
| RPC `assert_finance_owner` | Only caller is the Stripe sync — drop | — |
| Cron jobs | none exist | — |
| enum `billing_type` value `'stripe'` (organization subscriptions, Sept 2026) | SHARED, predates Module 7 — keep | — |
| Past audit-log rows (`project_start_from_stripe`, `project_start_exception`) | history — keep untouched | — |
| Card statement tables, rules, `expenses.client_id`/`vendor`, card RPCs | SHARED (Phase A/B) — keep | — |

### c. Frontend
| File | Status |
|---|---|
| `src/routes/finance.stripe.tsx` (Stripe payments page: sync, customer→client mapping, suggested start dates, EOSV exception toggle) | Stripe-only — delete |
| `src/lib/stripe/api.ts`, `sync.functions.ts`, `sync.server.ts`, `suggestions.ts`, `suggestions.test.ts` | Stripe-only — delete |
| `src/components/app/nav/nav-config.ts` "Stripe payments" link | Edit — remove that one item |
| `src/routeTree.gen.ts` | regenerated automatically |
| `src/lib/billing/api.ts`, `src/lib/platform/api.ts`, `src/routes/admin.*.tsx` | SHARED (platform subscription billing type) — keep |
| Project page / start date editing | no Stripe code there — untouched |

### d. Secrets, types, docs
- Secret `STRIPE_READONLY_KEY` — delete manually after rollback.
- `src/integrations/supabase/types.ts` — regenerated after the migration.
- `AGENTS.md` Stripe rule line — remove.

### e. Packages
No `stripe` npm package is installed (sync used plain `fetch`). Nothing to remove.

## 2. Migration SQL (new file, runs only after your approval)
```sql
drop trigger if exists projects_track_start_source on public.projects;
drop function if exists private.track_project_start_source();
drop function if exists public.accept_start_suggestion(uuid);
drop function if exists public.project_start_suggestions(uuid);
drop function if exists public.set_project_start_exception(uuid, boolean, text);
drop function if exists public.set_stripe_customer_client(uuid, uuid);
drop function if exists public.assert_finance_owner(uuid);
alter table public.projects drop column if exists start_date_source;
alter table public.projects drop column if exists stripe_suggestion_excluded;
alter table public.projects drop column if exists stripe_exception_reason;
drop table if exists public.stripe_charges;
drop table if exists public.stripe_customers;
drop table if exists public.stripe_sync_state;
```
(Dropping a table removes its indexes and policies too.)

## 3. Build order after approval
1. Run the migration; types regenerate.
2. Delete the Stripe page and `src/lib/stripe/`; remove the nav item; remove the AGENTS.md line.
3. Typecheck, run tests, grep "stripe" and list what remains with reasons.
