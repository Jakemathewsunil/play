create schema if not exists play_private;
revoke all on schema play_private from public, anon, authenticated;
create table play_private.owner (
 singleton boolean primary key default true check(singleton),
 google_sub text not null unique check(length(google_sub)>0),
 email text not null unique
);
alter table play_private.owner enable row level security;

create function public.play_signup(event jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select from play_private.owner o
 where lower(o.email)=lower(event#>>'{user,email}') and event#>>'{user,app_metadata,provider}'='google')
 then '{}'::jsonb else '{"error":{"http_code":403,"message":"Private workspace"}}'::jsonb end
$$;
revoke all on function public.play_signup(jsonb) from public,anon,authenticated;
grant execute on function public.play_signup(jsonb) to supabase_auth_admin;

create function public.play_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.identities i join play_private.owner o on i.provider_id=o.google_sub
 where i.user_id=auth.uid() and i.provider='google' and i.identity_data->>'email_verified'='true'
 and lower(i.identity_data->>'email')=lower(o.email))
$$;
revoke all on function public.play_owner() from public,anon;
grant execute on function public.play_owner() to authenticated;

create table play_private.preferences(
 owner_id uuid references auth.users(id) not null,
 id text not null, value text, version bigint generated always as identity unique,
 updated_at timestamptz not null default now(), deleted_at timestamptz,
 primary key(owner_id,id)
);
create table play_private.receipts(
 owner_id uuid references auth.users(id) not null, token uuid not null, request jsonb not null,
 result jsonb not null, created_at timestamptz not null default now(), primary key(owner_id,token)
);
alter table play_private.preferences enable row level security;
alter table play_private.receipts enable row level security;

create function public.play_sync(cursor_version bigint, mutation jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k text:=mutation->>'id'; v text:=mutation->>'value';
 token_id uuid:=(mutation->>'key')::uuid; prior play_private.receipts; current_row play_private.preferences;
 ack jsonb; changes jsonb;
begin
 if not public.play_owner() then raise exception 'Private workspace' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(872351);
 if mutation is not null then
  select * into prior from play_private.receipts where owner_id=u and token=token_id;
  if found then
   if prior.request<>mutation then raise exception 'Token reused'; end if;
   ack:=prior.result;
  else
   if (jsonb_typeof(mutation->'value') in ('string','null') and (
    (k='week' and v in ('0','1')) or
    (k='zone' and exists(select from pg_timezone_names where name=v)) or
    (k ~ '^category/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' and (v is null or length(trim(v)) between 1 and 60))
   )) is not true or octet_length(mutation::text)>2048 then raise exception 'Invalid preference'; end if;
   select * into current_row from play_private.preferences where owner_id=u and id=k;
   if (mutation->>'version')::bigint is distinct from coalesce(current_row.version,0)
    or current_row.deleted_at is not null then
    ack:=jsonb_build_object('conflict',true,'value',current_row.value,'version',coalesce(current_row.version,0));
   else
    insert into play_private.preferences(owner_id,id,value,deleted_at) values(u,k,v,case when v is null then now() end)
    on conflict(owner_id,id) do update set value=v,version=default,updated_at=now(),deleted_at=excluded.deleted_at
    returning * into current_row;
    ack:=jsonb_build_object('conflict',false,'value',v,'version',current_row.version);
   end if;
   insert into play_private.receipts(owner_id,token,request,result) values(u,token_id,mutation,ack);
  end if;
 end if;
 select coalesce(jsonb_agg(c order by c.version),'[]') into changes from
  (select id,value,version from play_private.preferences where owner_id=u and version>cursor_version order by version limit 200)c;
 return jsonb_build_object('changes',changes,'ack',ack);
end $$;
revoke all on function public.play_sync(bigint,jsonb) from public,anon;
grant execute on function public.play_sync(bigint,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('play','play',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy play_files on storage.objects for all to authenticated
 using(bucket_id='play' and split_part(name,'/',1)=auth.uid()::text and public.play_owner())
 with check(bucket_id='play' and split_part(name,'/',1)=auth.uid()::text and public.play_owner());
