-- Makes one Google account the only owner of this Play. Run in the Supabase
-- SQL editor. Never commit a copy with a real address in it.

-- Step 1, before the first sign-in: put in the owner's Google address.
insert into play_private.owner (google_sub, email)
values ('pending', 'OWNER_EMAIL_HERE');

-- Step 2, after the owner has tried "Continue with Google" once. Play says the
-- account has no access until this has run. Then sign in again.
update play_private.owner o
set google_sub = i.provider_id
from auth.identities i
where i.provider = 'google'
  and o.google_sub = 'pending'
  and i.identity_data->>'email_verified' = 'true'
  and lower(i.identity_data->>'email') = lower(o.email);
