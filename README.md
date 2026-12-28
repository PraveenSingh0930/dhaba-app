# Dhaba Billing & Inventory App

Zero-cost billing, inventory, and low-stock alert system for the dhaba.

## Stack (all free tiers)

- Frontend: React + Vite + Tailwind CSS
- Backend/DB/Auth: Supabase (Postgres, RLS, Auth)
- Hosting: Vercel or Netlify
- Code: GitHub
- Alerts: Telegram Bot API (+ email via Brevo or Resend, optional)
- Scheduled jobs: Supabase pg_cron or GitHub Actions cron

## Roles

SuperAdmin, Admin, Manager, Employee. The full permission matrix is in the project plan.

## Phase tracker

- [ ] Phase 0: Setup (in progress)
- [ ] Phase 1: Auth, users, roles
- [ ] Phase 2: Menu and item master
- [ ] Phase 3: Inventory and recipes
- [ ] Phase 4: Billing / POS
- [ ] Phase 5: Low-stock alerts
- [ ] Phase 6: Reports and dashboard
- [ ] Phase 7: Testing, security, go-live
- [ ] Phase 8: Later improvements (optional)

## Folder layout (planned)

```
dhaba-app/
  README.md
  docs/            plan, checklists, decisions
  supabase/        SQL migrations, RLS policies, seed data
  web/             React + Vite frontend (created in Phase 0 scaffold step)
  .env.example     placeholder env vars (never commit real keys)
```

## Security rules

- Never commit `.env` or any Supabase service-role key.
- Frontend uses only the Supabase anon key. Access control is enforced by Row Level Security.
