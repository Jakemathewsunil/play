# Notes for changing Play

## Where things are

| Path | What it holds |
| --- | --- |
| `src/theme.css` | All styling |
| `src/ui.tsx` | Shared pieces: headings, cards, chips, progress bars |
| `src/navigation.tsx` | Sidebar, groups and page names |
| `src/home.tsx`, `src/vision/picture.tsx` | Home and its vision board picture |
| `src/local.ts`, `src/merge.ts` | Records on the device, syncing and merging |
| `src/life/sticky.tsx`, `src/life/write.tsx`, `src/life/markdown.tsx` | Important shit: sticky notes, the note writer and Markdown |
| `src/inbox.tsx` | Empty your head: the task inbox as bullets under the sticky notes, each with sticky note, delete and plan buttons |
| `src/life/debt.ts`, `src/life/debts.tsx` | Money > Debts: reading sentences, balances and the pages |
| `src/quick.tsx`, `src/sentence.ts` | "Type it out": turns a sentence into a task, event, project or goal |
| `src/dictate.ts` | Dictation, using the speech recognition built into the browser |
| `src/account.tsx` | Google sign-in |
| `src/ics.ts`, `src/google.ts` | Google Calendar reading and its copy on the device |
| `src/backup.ts`, `src/zip.ts` | Backup and restore |
| `supabase/` | Database, owner setup and the calendar function |

## Rules

1. **Saved page names differ from the labels.** Plan is saved as `Planner`, Reset as `Weekly Reset`. Do not rename saved names. The database rejects names it does not know, and one rejected record stops syncing.
2. **Routines is not a saved page.** Never store it in the page order, recent pages or navigation settings.
3. **New kinds of data need a new migration first**, starting at `0008`. Never edit existing ones. Add the kind to the `record` pattern in `src/backup.ts` too, or backups will miss it.
4. **A deleted record id can never be used again.** Restoring a backup gives such records new ids.
5. **The Home picture is one `tile` record with a fixed id.** Never delete it. Remove only empties its `file`.
6. **`Vision Board` and `Knowledge Base` were removed at the owner's request.** Do not bring them back, but keep both names at the end of the saved page order (`retired` in `src/navigation.tsx`), because the database requires all 25.
7. **Google events are view only** and live in their own database on the device. Never put them in `rows`. Never put a calendar link in code, logs or errors.
8. **The greeting name** is stored only on the device (`play.name`).
9. **Important shit (sticky notes) is saved as `Vision Board`** in the page order, recent pages and `nav/`, because the database does not know its name. `stored` and `loaded` in `src/navigation.tsx` translate. Each note is a `tile` record under the board id ending in `0002`, with whole-number places (x and y 0 to 100, w 12 to 100, h 10 to 100).
10. **Type it out uses no AI.** `src/sentence.ts` is plain patterns, and nothing saves until the owner confirms the preview. A deadline holds no time, so "by 5 pm Friday" becomes a deadline plus a reminder. Dictation needs `microphone=(self)` in `public/_headers`.
11. **Debts are `debtor/` and `debt/` records** and need migration `0007`. The cloud refuses any field it does not list there.

Check every change with `npm test`, `npm run e2e` and `npm run build`.
