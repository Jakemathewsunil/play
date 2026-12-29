-- Incremental owner-only Knowledge support after 0005.
create or replace function play_private.knowledge(k text,v text) returns boolean language plpgsql stable set search_path='' as $$
declare
 a text[]; t text:=split_part(k,'/',1); x jsonb; f text;
 uid text:='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
begin
 if v is null then return false; end if;
 if k='knowledgeGroup' then return v in ('open','closed'); end if;
 if k ~ '^nav/(Learning|Knowledge Base)$' then return v in ('visible','pinned','hidden'); end if;
 if k in ('dashboard','recent','order') then
 a:=string_to_array(v,',');
 if cardinality(a)<>(select count(distinct val) from unnest(a) val) then return false; end if;
 if k='dashboard' then return a <@ array['Schedule','Tasks','Priorities','Habits','Upcoming','Projects','Week','Actions','Goals','Challenges','Vision Board','Meals','Money','Bills','Trips','Birthdays','Learning']; end if;
 return a <@ array['Home','Planner','Tasks','Habits','Projects','Calendar','Categories','Personalization','Storage','Synchronization','Account','Navigation','Weekly Reset','Your Year','Life Wheel','Vision Board','Goals','Bucket List','Challenges','Meals','Money','Travel','Household','People','Learning','Knowledge Base'] and
 case when k='order' then cardinality(a)=25 and not 'Navigation'=any(a) else cardinality(a) between 1 and 3 end; end if;
 if t not in ('skill','skillLog','page','revision') or k !~ ('^'||t||'/'||uid||'$') then return false; end if;
 x:=v::jsonb;
 if (jsonb_typeof(x)='object' and x->>'id'=k) is not true then return false; end if;
 if t in ('revision','skillLog') then
 return x->>'source'=x->'record'->>'id' and x->>'date'=x->'record'->>'date'
 and x->>'at'=x->'record'->>'updated' and split_part(x->>'source','/',1)=case when t='revision' then 'page' else 'skill' end
 and play_private.knowledge(x->>'source',(x->'record')::text);
 end if;
 foreach f in array array['title','category','created','updated','date'] loop
 if jsonb_typeof(x->f) is distinct from 'string' then return false; end if;
 end loop;
 if x->>'kind' is distinct from t or length(trim(x->>'title')) not between 1 and 200 or (x->>'date')<>to_char((x->>'date')::date,'YYYY-MM-DD') then return false; end if;
 perform (x->>'updated')::timestamptz,(x->>'created')::timestamptz;
 if t='skill' then
 return jsonb_typeof(x->'description')='string' and jsonb_typeof(x->'target')='string' and jsonb_typeof(x->'start')='string'
 and x->>'start'=to_char((x->>'start')::date,'YYYY-MM-DD') and jsonb_typeof(x->'progress')='number'
 and x->>'progress' ~ '^(100|[0-9]{1,2})$' and x->>'status' in ('Active','Completed','Archived')
 and (x->>'status'<>'Completed' or x->>'progress'='100')
 and jsonb_typeof(x->'links')='array' and not exists(select from jsonb_array_elements_text(x->'links') l where l is null or l !~ ('^page/'||uid||'$'));
 end if;
 return jsonb_typeof(x->'parent')='string' and (x->>'parent'='' or x->>'parent' ~ ('^page/'||uid||'$'))
 and jsonb_typeof(x->'body')='string' and jsonb_typeof(x->'tags')='string' and jsonb_typeof(x->'deleted')='boolean'
 and jsonb_typeof(x->'files')='array' and not exists(select from jsonb_array_elements_text(x->'files') l where l is null or l !~ ('^file/'||uid||'$'));
exception when others then return false;
end $$;

-- Validate under play_sync's existing transaction lock, including concurrent moves.
create or replace function play_private.valid_tree(u uuid,k text,x jsonb) returns boolean language plpgsql stable set search_path='' as $$
declare p text:=x->>'parent'; seen text[]:=array[k]; node jsonb;
begin
 if (x->>'deleted')::boolean and exists(select from play_private.preferences where owner_id=u and case when id like 'page/%' then value::jsonb->>'parent'=k and value::jsonb->>'deleted'='false' else false end) then return false; end if;
 while p<>'' loop
 if p=any(seen) then return false; end if;
 seen:=array_append(seen,p);
 select value::jsonb into node from play_private.preferences where owner_id=u and id=p;
 if node is null or node->>'deleted'='true' then return false; end if;
 p:=node->>'parent';
 end loop;
 return true;
end $$;
revoke all on function play_private.valid_tree(uuid,text,jsonb),play_private.knowledge(text,text) from public,anon,authenticated;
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
    play_private.knowledge(k,v) or play_private.valid_setting(k,v,u) or play_private.lifestyle(k,v) or play_private.vision(k,v) or play_private.product(k,v) or
    (k='week' and v in ('0','1')) or
    (k='zone' and exists(select from pg_timezone_names where name=v)) or
    (k ~ '^category/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' and (v is null or length(trim(v)) between 1 and 60))
   )) is not true or octet_length(mutation::text)>262144 then raise exception 'Invalid preference'; end if;
   select * into current_row from play_private.preferences where owner_id=u and id=k;
   if (mutation->>'version')::bigint is distinct from coalesce(current_row.version,0)
    or (case when k like 'page/%' then not play_private.valid_tree(u,k,v::jsonb) else false end)
    or (split_part(k,'/',1) in ('revision','skillLog') and current_row.version is not null and v is distinct from current_row.value)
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
