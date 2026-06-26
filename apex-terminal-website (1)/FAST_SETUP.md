# APEX TERMINAL — Fast Setup Guide (No Coding Knowledge Needed)

Follow every step in order, top to bottom. Don't skip ahead. Takes about 30-40 minutes total.

Every link below is real and clickable — click it to open that exact page.

---

## PART 1 — Create your database (Supabase)

**1.1** Click this link: **[supabase.com/dashboard/sign-up](https://supabase.com/dashboard/sign-up)**

**1.2** On that page, either:
   - Type your email + a password and click **"Sign up"**, OR
   - Click **"Continue with GitHub"** (works even if you don't have GitHub yet — it'll let you create one on the spot)

**1.3** If you signed up with email, check your inbox for a confirmation email and click the link in it.

**1.4** You'll land on your Supabase dashboard. Click the green **"New Project"** button.

**1.5** A form appears. Fill in:
   - **Name**: type `apex-terminal`
   - **Database Password**: click the **"Generate a password"** button next to the field
   - Click the small **eye icon** next to the password to reveal it, then **copy it** and paste it into your phone's Notes app or a sticky note right now, labeled "Supabase DB password" — you will not be shown this again
   - **Region**: open the dropdown, pick the one nearest you (e.g. "Mumbai (South Asia)" or "Singapore" if you're in India)

**1.6** Click **"Create new project"**

**1.7** A progress screen appears ("Setting up your project..."). Wait here — takes 1-2 minutes. Don't close the tab.

**1.8** Once it switches to your project's main dashboard, look at the **left sidebar**. Find the icon that looks like `>_` (a terminal symbol) labeled **"SQL Editor"** and click it.

**1.9** Click the **"+ New query"** button (top left of the page).

**1.10** A blank text box appears. Now:
   - Open the file named **`schema.sql`** from the project folder I gave you (right-click it → Open with → Notepad, or just double-click it)
   - Press **Ctrl+A** (select all), then **Ctrl+C** (copy)
   - Click inside the blank box in Supabase, press **Ctrl+V** (paste)

**1.11** Click the green **"Run"** button (bottom right corner of the editor, or press Ctrl+Enter)

**1.12** You should see **"Success. No rows returned"** in green at the bottom. 
   - If you see **red text** instead, stop here and send me a screenshot of exactly what it says.

**1.13** Now click the **gear icon ⚙** at the very bottom of the left sidebar (Project Settings), then click **"API"** in the list that opens.

**1.14** On this page you'll see:
   - **Project URL** — looks like `https://abcdefghijk.supabase.co`
   - A key labeled either **"anon public"** or **"Publishable key"** (depends on your account's age — either is correct) — looks like a long string starting with `eyJ...`

**1.15** Copy both values into your Notes app, clearly labeled:
```
SUPABASE URL: https://abcdefghijk.supabase.co
SUPABASE KEY: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

✅ **Part 1 done.** Keep this Notes app open — you'll paste these two values again in Parts 3 and 5.

---

## PART 2 — Install GitHub Desktop (so you never have to type commands)

**2.1** Click this link: **[desktop.github.com](https://desktop.github.com/)**

**2.2** Click the big **"Download for Windows"** button (it auto-detects your operating system; if you're on a Mac it'll say Mac instead)

**2.3** Once downloaded, open the file (usually appears at the bottom of your browser, or check your **Downloads** folder) and let it install — it installs itself automatically, no buttons to click.

**2.4** GitHub Desktop opens automatically. Click **"Sign in to GitHub.com"**

**2.5** Your browser opens a GitHub login page.
   - If you already made a GitHub account in Part 1 (via "Continue with GitHub"), sign in with that.
   - If not, click **"Create an account"** on that page, sign up with your email, then come back and sign in.

**2.6** After signing in, your browser will ask to open GitHub Desktop — click **"Open GitHub Desktop"** / **"Allow"**.

✅ **Part 2 done.**

---

## PART 3 — Prepare the project folder on your computer

**3.1** Find the zip file I gave you: `apex-terminal-website.zip`. Right-click it → **"Extract All"** (Windows) or double-click it (Mac). Save the resulting folder somewhere you'll remember, like your Desktop.

**3.2** Open that folder. You should see files like `package.json`, a `src` folder, `schema.sql`, etc.

**3.3** Find the file named **`.env.example`**. Right-click it → **Copy**, then right-click in empty space in the same folder → **Paste**. This creates a copy.

**3.4** Rename that copy to exactly: `.env.local`
   - Right-click the copy → **Rename**
   - Type `.env.local` and press Enter
   - **If Windows won't let you start a filename with a dot**: open Notepad (search "Notepad" in your Start menu), go to **File → Open**, navigate to the project folder, open `.env.example`, then go to **File → Save As**, change "Save as type" to **"All Files"**, and in the filename box type `.env.local` exactly (including the dot), then Save.

**3.5** Open `.env.local` with Notepad (right-click → Open with → Notepad). Replace its contents with your real values from Part 1, step 1.15:

```
VITE_SUPABASE_URL=https://abcdefghijk.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

(no quote marks, no spaces around the `=` sign — just paste your real values directly after each `=`)

**3.6** Save the file (Ctrl+S) and close Notepad.

✅ **Part 3 done.**

---

## PART 4 — Upload your project to GitHub (all clicking, no typing)

**4.1** Open **GitHub Desktop** (search for it in your Start menu if it's not already open)

**4.2** Click the **"File"** menu (top left) → **"Add local repository..."**

**4.3** Click **"Choose..."**, browse to and select your `apex-terminal-website` folder from Part 3, then click **"Select Folder"**

**4.4** GitHub Desktop will say: *"This directory does not appear to be a Git repository."* Click the blue link **"create a repository here"**

**4.5** A form appears with your folder name already filled in. Leave everything as-is, click **"Create Repository"** (bottom right)

**4.6** You'll now see a list of files on the left side, all with checkmarks — this means they're ready to be saved as your first version.

**4.7** At the bottom left, click into the box that says **"Summary (required)"** and type: `Initial commit`

**4.8** Click the blue **"Commit to main"** button right below that.

**4.9** At the top of the window, click **"Publish repository"**

**4.10** A box appears asking for a name (already filled) and visibility:
   - **Leave "Keep this code private" checked** (recommended — this is your trading data's home)
   - Click **"Publish Repository"**

That's it — your code is now safely on GitHub.

✅ **Part 4 done.**

---

## PART 5 — Make it a live website (Vercel)

**5.1** Click this link: **[vercel.com/signup](https://vercel.com/signup)**

**5.2** Click **"Continue with GitHub"** (this links the two services automatically — recommended over signing up separately)

**5.3** A GitHub permission screen appears — click **"Authorize Vercel"**

**5.4** You'll land on your Vercel dashboard. Click **"Add New..."** (top right) → **"Project"**

**5.5** Under "Import Git Repository", find **`apex-terminal-website`** in the list and click **"Import"** next to it.
   - If you don't see it, click **"Adjust GitHub App Permissions"** and grant Vercel access to that repo.

**5.6** On the "Configure Project" screen:
   - Vercel will auto-detect "Vite" as the framework — leave that as-is
   - Click to expand **"Environment Variables"**
   - In the **Name** box type: `VITE_SUPABASE_URL` — in the **Value** box paste your Supabase URL from Part 1
   - Click **"Add"**
   - Add another: Name = `VITE_SUPABASE_ANON_KEY`, Value = your Supabase key from Part 1
   - Click **"Add"** again

**5.7** Click the black **"Deploy"** button.

**5.8** Wait about 60 seconds. You'll see a checklist of build steps completing, then confetti on screen — that means it worked.

**5.9** Click **"Continue to Dashboard"**, then click on the website preview thumbnail (or copy the link shown, something like `apex-terminal-website.vercel.app`)

🎉 **That link is now your real, permanent website.**

---

## PART 6 — Test that everything works

**6.1** On your new live link, sign up with your real email and a password (this is a new account, separate from your Supabase/GitHub/Vercel logins — it's just for your trading journal)

**6.2** Log one test trade.

**6.3** Open the **exact same website link** on your phone's browser.

**6.4** Sign in with the **same email and password** you used in step 6.1.

**6.5** Your test trade should appear immediately. If it does, cross-device sync is confirmed working.

---

## HOW FUTURE CHANGES WORK FROM NOW ON

1. Ask me for a change, same as always.
2. I give you an updated file.
3. Replace the matching file inside your `apex-terminal-website` folder on your computer.
4. Open **GitHub Desktop** — it automatically detects and lists the changed file.
5. Type a short note in the "Summary" box (e.g. `Updated dashboard`).
6. Click **"Commit to main"**.
7. Click **"Push origin"** (top right).
8. Vercel notices the push automatically and rebuilds your site — live again in about a minute, with no further action needed from you.

You can watch progress any time at **[vercel.com/dashboard](https://vercel.com/dashboard)** under your project's "Deployments" tab.

---

## If something goes wrong

- **Red error in the Supabase SQL Editor** → copy the exact red text and send it to me
- **Vercel build fails (red X instead of confetti)** → click the failed deployment → find "Build Logs" → copy the error text → send it to me
- **Sign-up email never arrives** → check spam folder; Supabase's free tier sometimes delays confirmation emails by a few minutes
- **Anything on your screen doesn't match this guide** → send me a screenshot, exact wording sometimes shifts between software versions and I'll adjust

