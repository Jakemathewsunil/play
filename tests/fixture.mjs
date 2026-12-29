import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
export async function fixture() {
	const sql = new PGlite();
	const uid = crypto.randomUUID(),
		other = crypto.randomUUID();
	await sql.exec(`create role anon; create role authenticated; create role supabase_auth_admin;
create schema auth; create table auth.users(id uuid primary key);
insert into auth.users values('${uid}'),('${other}');
create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
insert into auth.identities values('${uid}','google','subject','{"email_verified":true,"email":"owner@example.org"}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated;grant all on storage.objects to authenticated;`);
	await sql.exec(
		await readFile("supabase/migrations/0001_preferences.sql", "utf8"),
	);
	await sql.exec(
		await readFile("supabase/migrations/0002_foundation.sql", "utf8"),
	);
	await sql.exec(
		(
			await readFile("supabase/migrations/0003_productivity.sql", "utf8")
		).replace(/^\uFEFF/, ""),
	);
	await sql.exec(
		(await readFile("supabase/migrations/0004_vision.sql", "utf8")).replace(
			/^\uFEFF/,
			"",
		),
	);
	await sql.exec(
		(await readFile("supabase/migrations/0005_lifestyle.sql", "utf8")).replace(
			/^\uFEFF/,
			"",
		),
	);
	await sql.exec(
		await readFile("supabase/migrations/0006_knowledge.sql", "utf8"),
	);
	await sql.exec(await readFile("supabase/migrations/0007_debts.sql", "utf8"));
	await sql.exec(
		`insert into play_private.owner(google_sub,email) values('subject','owner@example.org'); set role authenticated;set test.uid='${other}'`,
	);
	const transfer = async (c, m) =>
		(
			await sql.query("select public.play_sync($1,$2) as result", [
				c,
				m ? JSON.stringify(m) : null,
			])
		).rows[0].result;
	return { uid, other, sql, transfer };
}
