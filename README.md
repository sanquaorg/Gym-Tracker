# Gym Tracker

An installable web app for logging gym sets, runs and rest days, with weekly progress and goals. Each person signs in and sees only their own data.

Built with React, Vite and Supabase (login and Postgres database).

## 1. Create the database

1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it once. Then do the same with `supabase/functions.sql`. Run `functions.sql` again whenever it changes.
3. In the project's API settings, copy the **Project URL** and the **publishable (anon) key**. Never use the secret or `service_role` key in this app.

## 2. Run it locally

Copy `.env.example` to `.env.local`, fill in the two values, then:

```
npm install
npm run dev
```

`npm test` runs the unit tests and `npm run build` makes the production build in `dist/`.

## 3. Host it on GitHub Pages

1. In the repo, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. `.github/workflows/deploy.yml` tests, builds and publishes the site.
3. In Supabase, open **Authentication > URL Configuration** and set **Site URL** to the site address (`https://sanquaorg.github.io/Gym-Tracker/`). Add it under **Redirect URLs** too. Sign-up and password reset emails link there.

The Supabase URL and publishable key are in the workflow file. They are designed to be public; row-level security protects the data. If you rename the repo, change `base` in `vite.config.ts` and `id` in `public/manifest.webmanifest`.

Supabase's built-in email sender is heavily rate-limited. Before inviting other people, set up custom SMTP in Supabase.

## 4. Install it on your phone

Open the site address in Chrome on Android, then choose **⋮ > Add to Home screen > Install**.

## Good to know

- New accounts start with the exercises and general rules in `supabase/functions.sql`.
- **Goals & rules > Import plan file** loads personal goals from a JSON file. Plan files named `my-plan.json` are git-ignored.
- **Progress > Download my data** saves a user's whole account to a JSON file. Supabase's free plan has no automatic backups, so do this regularly. **Restore from backup** adds whatever is missing from a file and never changes existing entries.
- The app opens offline, but loading and saving data needs a connection.
- Weeks run Saturday to Friday. The weekday plan is `PLAN` in `src/lib.ts`.
