# Play

A private, single-owner life tracker: tasks, plan, habits, routines, projects, goals, life wheel, meals, money and debts, travel, household, people and learning. It works offline, syncs between devices, shows Google Calendar events (view only), has one vision board picture at the top of Home, and turns a typed or spoken sentence into a task, event, project or goal without any AI.

**Coding agents: follow [AGENTS.md](AGENTS.md) from top to bottom.** It rebuilds and hosts the whole app.

- **Site:** React, TypeScript and Vite. The build is plain static files, hosted on Cloudflare Pages.
- **Backend:** Supabase (Postgres, Google sign-in, private file storage, one Edge Function).
- **Cost:** made to run on the free plans of both.

This repository holds the code only. It has no personal records, photos, keys or calendar links. Restore records from a Play backup file (Settings > Storage > Backup in the app).
