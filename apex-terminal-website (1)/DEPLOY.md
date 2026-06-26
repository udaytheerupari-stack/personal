# Apex Terminal — Deployment Guide

This turns your trading journal into a real website with login, and data that
syncs across every device you sign into. Follow these steps in order.

---

## Part 1 — Supabase (your database + login system)

1. Go to **supabase.com** → sign up (you can sign in with GitHub).
2. Click **New Project**.
   - Name: anything, e.g. `apex-terminal`
   - Database password: choose one and **save it somewhere safe**
   - Region: pick one close to you (e.g. Mumbai or Singapore)
3. Wait ~2 minutes for it to finish setting up.
4. Once it's ready, open **SQL Editor** (left sidebar) → **New query**.
5. Open the `schema.sql` file included with this project, copy all of it,
   paste it into the SQL editor, and click **Run**.
   - This creates the `user_data` table (where all your trades/settings live)
   - It also creates a private storage bucket for trade screenshots
   - Row Level Security is enabled automatically — your data is locked to your login
6. Go to **Project Settings → API** (left sidebar, gear icon → API).
   - Copy the **Project URL**
   - Copy the **anon public key**
   - You'll paste both of these into a file in Part 3 — keep this tab open.

---

## Part 2 — GitHub (where your code lives)

1. Go to **github.com** → sign in.
2. Click **New repository**.
   - Name it anything, e.g. `apex-terminal`
   - Keep it **Private** (recommended, since it's your trading data's home)
   - Don't add a README/gitignore (we already have one)
3. On your computer, open a terminal in the project folder (the one
   containing `package.json`, `src/`, etc.) and run:

   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/apex-terminal.git
   git push -u origin main
   ```

   Replace `YOUR-USERNAME` with your actual GitHub username. GitHub will show
   you this exact command on the new repo's page too.

---

## Part 3 — Connect your Supabase keys

1. In your project folder, find the file `.env.example`.
2. Make a copy of it named exactly `.env.local` (same folder).
3. Open `.env.local` and paste in your real values from Part 1, step 6:

   ```
   VITE_SUPABASE_URL=https://your-actual-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-actual-anon-key-here
   ```

4. **Do not commit this file to GitHub** — it's already listed in `.gitignore`
   so `git add .` will skip it automatically. This keeps your keys private.

---

## Part 4 — Vercel (hosting + auto-deploy)

1. Go to **vercel.com** → sign up using your **GitHub account** (this makes
   the next step one click).
2. Click **Add New → Project**.
3. Select your `apex-terminal` GitHub repo → **Import**.
4. Vercel will auto-detect it's a Vite project. Before clicking Deploy:
   - Expand **Environment Variables**
   - Add `VITE_SUPABASE_URL` → paste your Supabase project URL
   - Add `VITE_SUPABASE_ANON_KEY` → paste your Supabase anon key
5. Click **Deploy**.
6. After ~1 minute, you'll get a live URL like `apex-terminal.vercel.app`.
   That's your real website — open it, sign up with your email, and start
   logging trades.

---

## Part 5 — Confirm cross-device sync works

1. Open your `.vercel.app` link on your laptop → sign up with your email →
   log a test trade.
2. Open the **same link** on your phone (or any other device/browser) →
   sign in with the **same email and password**.
3. Your test trade should appear immediately. That confirms the database
   (not your device) is the source of truth.

---

## How future updates work, from here on

This is the part that makes ongoing changes painless:

1. You ask me (Claude) for a change, the same way you have been.
2. I edit the code and hand you the updated file(s).
3. You replace the matching file(s) in your local project folder.
4. Run:

   ```bash
   git add .
   git commit -m "describe the change"
   git push
   ```

5. Vercel sees the push automatically and rebuilds your site — usually live
   within 1–2 minutes, with **zero manual redeployment steps**.

You can check progress any time in your Vercel dashboard under **Deployments**.

---

## Known limitations worth knowing about

- **Screenshots** are currently still stored as base64 text inside your trade
  records (same as before), not yet using the Supabase Storage bucket the
  schema sets up for them. This works, but will hit size limits faster if you
  attach many screenshots. Worth revisiting once you're using the site
  regularly — ask me and I'll wire up real file uploads.
- **Map data** is still a stylized vector map, not real satellite/GeoJSON data
  — that hasn't changed in this migration.
- The **anon key** is safe to expose in frontend code by design (Supabase's
  Row Level Security is what actually protects your data) — but never share
  your database password or any "service role" key if Supabase shows you one.
