# Phases 3 to 7: test and backup checklist

## Phase 3: inventory and recipes
- [ ] Add ingredient (e.g. Paneer, g, alert at 500). Record purchase of 2000. Stock shows 2000.
- [ ] Wastage without a reason is blocked.
- [ ] Wastage larger than the stock left is blocked.
- [ ] Recipe for a dish uses only units from the ingredient's family.

## Phase 4: billing
- [ ] Takeaway bill with two items. Bill number increases by one.
- [ ] Dine-in without a table number is blocked.
- [ ] With "Deduct kitchen stock" on, the recipe stock goes down after the bill.
- [ ] With it off, stock does not change.
- [ ] Print the receipt (Print button) and check it on the thermal printer (80 mm).
- [ ] Bills tab shows the bill. Export CSV opens in Excel or Google Sheets.

## Phase 5: low-stock alerts
- [ ] Dashboard lists ingredients at or below their alert level.
- [ ] Telegram alerts are NOT built yet. They need a bot token from @BotFather, stored as a Cloudflare secret. See the README before adding them.

## Phase 6: reports
- [ ] Dashboard shows today's sales, bill count, average bill, and payment split.
- [ ] Top items shows the last 7 days.

## Phase 7: testing and backup
- [ ] Sign in as each role (SuperAdmin, Admin, Manager, Employee). Check each role sees only the allowed tabs and buttons.
- [ ] Employee cannot change stock or the menu. Manager can.
- [ ] Monthly backup: in the Bills tab, export CSV for the month and keep it outside the app (Google Drive or a USB drive).
- [ ] Supabase's free plan has no automatic backups beyond a short window, so the CSV export is the backup.
- [ ] Turn on leaked-password protection: Supabase dashboard > Authentication > Providers > Email. (Still open from Phase 1.)
- [ ] Never put the service_role key in code, Cloudflare, or .env files that are committed.
