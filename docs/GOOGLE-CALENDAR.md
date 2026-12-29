# Show Google Calendar in Play

Do this on a computer. The private link lets anyone who has it read that calendar, so paste it only into Supabase. Never put it in a chat, a file or the website.

## 1. Copy the private link from Google

1. Open calendar.google.com, then the gear, then Settings.
2. On the left, under "Settings for my calendars", click your calendar.
3. Scroll to "Integrate calendar" and copy **Secret address in iCal format**. Not the public address.

## 2. Save the link in Supabase

1. Open your Play project at supabase.com/dashboard.
2. Go to Edge Functions, then Secrets.
3. Add a secret. Name: `GOOGLE_CALENDAR_LINKS`. Value: the link you copied.
4. For more calendars, put all the links in that one value with a space between them (up to 10).

## 3. Add the helper code

1. In Edge Functions, choose to deploy a new function using the editor.
2. Name it exactly `google-calendar`.
3. Delete the sample code. Paste everything from `supabase/functions/google-calendar/index.ts`.
4. Deploy.
5. In the function's Settings, turn off "Verify JWT with legacy secret" and save. This project signs people in with newer keys, which that check does not accept. The function does its own check and answers only the owner.

## 4. Check it

After the new version of Play is published, open Play, then Settings, Calendar, and press Check now. Your calendar's name should appear with "Connected".

## If something is wrong

- "Not connected yet": the function is missing, or its name is not exactly `google-calendar`.
- "The private calendar link hasn't been added": check the secret's name and that the whole link was pasted.
- "Google didn't accept its private link": the link was reset. Copy the new one into the secret.
- If the link ever leaks, press Reset beside it in Google Calendar, then update the secret.
