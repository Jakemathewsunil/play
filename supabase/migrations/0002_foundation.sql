-- Restrict uploads to immutable object paths and defer removal until tombstoned.
drop policy play_files on storage.objects;
create policy play_download on storage.objects for select to authenticated
 using(bucket_id='play' and split_part(name,'/',1)=auth.uid()::text and public.play_owner());
create policy play_upload on storage.objects for insert to authenticated
 with check(bucket_id='play' and name ~ ('^'||auth.uid()::text||'/file/[0-9a-f-]{36}$') and public.play_owner());
create function public.play_deleted(object_name text) returns boolean language sql stable security definer set search_path='' as $$
 select public.play_owner() and exists(select from play_private.preferences where owner_id=auth.uid()
 and id like 'file/%' and auth.uid()::text||'/'||id=object_name and deleted_at is not null)
$$;
revoke all on function public.play_deleted(text) from public,anon;
grant execute on function public.play_deleted(text) to authenticated;
create policy play_remove on storage.objects for delete to authenticated
 using(bucket_id='play' and public.play_deleted(name));

create function play_private.valid_setting(k text,v text,u uuid) returns boolean language plpgsql stable set search_path='' as $$
declare m jsonb; parts text[];
begin
 if k='currency' then return v ~ '^[A-Z]{3}$'; end if;
 if k='clock' then return v in ('12','24'); end if;
 if k in ('rail','group') then return v in ('open','closed'); end if;
 if k ~ '^nav/(Calendar|Categories|Personalization|Storage|Synchronization|Account)$' then return v in ('visible','hidden','pinned'); end if;
 if k in ('order','recent') then
 parts:=string_to_array(v,',');
 return parts <@ array['Calendar','Categories','Personalization','Storage','Synchronization','Account','Navigation']
 and cardinality(parts)= (select count(distinct x) from unnest(parts)x)
 and case when k='order' then cardinality(parts)=6 and not 'Navigation'=any(parts) else cardinality(parts) between 1 and 3 end;
 end if;
 if k ~ '^file/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
 if v is null then return true; end if;
 m:=v::jsonb;
 return jsonb_typeof(m)='object' and m-array['name','size','hash','type']='{}'::jsonb
 and jsonb_typeof(m->'name')='string' and length(trim(m->>'name')) between 1 and 150
 and (m->>'name') !~ '[[:cntrl:]/]' and position(chr(92) in m->>'name')=0
 and m->>'type' in ('image/jpeg','image/webp','image/png','application/pdf')
 and jsonb_typeof(m->'size')='number' and (m->>'size')::integer between 1 and 10485760
 and m->>'hash' ~ '^[0-9a-f]{64}$'
 and exists(select from storage.objects where bucket_id='play' and name=u::text||'/'||k);
 end if;
 return false;
end $$;
create or replace function public.play_sync(cursor_version bigint, mutation jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k text:=mutation->>'id'; v text:=mutation->>'value';
 token_id uuid:=(mutation->>'key')::uuid; prior play_private.receipts; current_row play_private.preferences;
 ack jsonb; changes jsonb;
begin
 if not public.play_owner() then raise exception 'Private workspace' using errcode='42501'; end if;
 if cursor_version is null or cursor_version<0 then raise exception 'Invalid cursor'; end if;
 perform pg_advisory_xact_lock(872351);
 if mutation is not null then
  select * into prior from play_private.receipts where owner_id=u and token=token_id;
  if found then
   if prior.request<>mutation then raise exception 'Token reused'; end if;
   ack:=prior.result;
  else
   if (jsonb_typeof(mutation->'value') in ('string','null') and (
    play_private.valid_setting(k,v,u) or
    (k='week' and v in ('0','1')) or
    (k='zone' and exists(select from pg_timezone_names where name=v)) or
    (k ~ '^category/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' and (v is null or length(trim(v)) between 1 and 60))
   )) is not true or octet_length(mutation::text)>2048 then raise exception 'Invalid preference'; end if;
   select * into current_row from play_private.preferences where owner_id=u and id=k;
   if (mutation->>'version')::bigint is distinct from coalesce(current_row.version,0)
    or current_row.deleted_at is not null or (k like 'file/%' and current_row.version is not null and v is not null) then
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
