# Gym Tracker

An installable web app for logging gym sets, runs and rest days, with weekly progress and goals. Each person signs in and sees only their own data.

Built with React, Vite and Supabase (login and Postgres database).

## 1. Create the database

1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it once.
3. In the project's API settings, copy the **Project URL** and the **publishable (anon) key**. Never use the secret or `service_role` key in this app.

## 2. Run it locally

Copy `.env.example` to `.env.local`, fill in the two values, then:

```
npm install
npm run dev
```

`npm test` runs the unit tests and `npm run build` makes the production build in `dist/`.

## 3. Host it on Vercel

1. Push this repo to GitHub.
2. At https://vercel.com, choose **Add New > Project** and import the repo. Vercel detects Vite.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` as environment variables, then deploy.
4. In Supabase, open **Authentication > URL Configuration** and set **Site URL** to your Vercel address. Sign-up and password reset emails link there.

Supabase's built-in email sender is heavily rate-limited. Before inviting other people, set up custom SMTP in Supabase.

## 4. Install it on your phone

Open the Vercel address in Chrome on Android, then choose **⋮ > Add to Home screen > Install**.

## Good to know

- New accounts start with the exercises and general rules in `supabase/schema.sql`.
- **Goals & rules > Import plan file** loads personal goals from a JSON file. Plan files named `my-plan.json` are git-ignored.
- The app opens offline, but loading and saving data needs a connection.
- Weeks run Saturday to Friday. The weekday plan is `PLAN` in `src/lib.ts`.
