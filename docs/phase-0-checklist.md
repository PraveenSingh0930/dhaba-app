# Phase 0: Setup checklist

Goal: accounts, repo, and a "hello world" deployed to a free URL.

## Steps you do yourself (accounts need your personal details and passwords)

- [ ] GitHub account. Create a repo named `dhaba-app` (private is fine).
- [ ] Supabase account. Create a project (choose the region closest to you, e.g. Mumbai).
- [ ] Vercel or Netlify account. Connect it to the GitHub repo.
- [ ] Telegram: message @BotFather, create a bot, save the bot token securely.
- [ ] Brevo or Resend account (optional, for email alerts).
- [ ] Keep all keys in a password manager. Do not paste them into chat or commit them.

## Steps I will do (once Node and npm are available on your Mac)

- [ ] Scaffold `web/` with React + Vite + Tailwind.
- [ ] Add `.gitignore` (node_modules, .env, dist).
- [ ] Add `.env.example` with placeholder names only.
- [ ] Run the dev server locally and confirm "hello world" loads.
- [ ] Initialize git, make the first commit.

## Done when

- [ ] Local dev server runs at http://localhost:5173.
- [ ] Repo is pushed to GitHub.
- [ ] Vercel/Netlify shows a live URL with the hello-world page.
- [ ] Supabase project exists and its URL and anon key are saved in your password manager.
