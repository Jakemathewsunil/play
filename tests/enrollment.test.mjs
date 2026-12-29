import { fixture } from "./fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
test("Owner enrollment restricts signup and requires verified Google identity", async () => {
	const { sql, uid, other } = await fixture();
	try {
		await sql.exec("reset role; delete from play_private.owner");
		const signup = async (email, provider) =>
			(
				await sql.query("select public.play_signup($1::jsonb) as result", [
					JSON.stringify({ user: { email, app_metadata: { provider } } }),
				])
			).rows[0].result;
		await sql.exec(
			"insert into play_private.owner (email, google_sub) values ('owner@example.org', 'pending-verification') on conflict (singleton) do nothing",
		);
		assert.deepEqual(await signup("owner@example.org", "google"), {});
		assert.equal(
			(await signup("other@example.org", "google")).error.http_code,
			403,
		);
		assert.equal(
			(await signup("owner@example.org", "email")).error.http_code,
			403,
		);
		const verify = async (id) => {
			await sql.exec(`set test.uid='${id}'`);
			return (await sql.query("select public.play_owner() as allowed")).rows[0]
				.allowed;
		};
		assert.equal(await verify(uid), false);
		const bind = `update play_private.owner o
set google_sub = (
  select i.provider_id from auth.identities i
  where i.provider = 'google'
    and lower(i.identity_data->>'email') = lower(o.email)
    and i.identity_data->>'email_verified' = 'true'
)
where o.google_sub = 'pending-verification'
returning true as linked`;
		await sql.exec(
			"update auth.identities set identity_data=identity_data || '{\"email_verified\":false}'::jsonb",
		);
		await assert.rejects(sql.query(bind), /null value/);
		await sql.exec(
			"update auth.identities set identity_data=identity_data || '{\"email_verified\":true}'::jsonb",
		);
		assert.equal((await sql.query(bind)).rows[0].linked, true);
		assert.equal((await sql.query(bind)).rows.length, 0);
		assert.equal(await verify(uid), true);
		assert.equal(await verify(other), false);
	} finally {
		await sql.close();
	}
});
