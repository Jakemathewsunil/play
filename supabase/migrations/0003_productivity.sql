-- Extend the owner-only versioned feed. Occurrences and check-ins sync separately.
create or replace function play_private.product(k text,v text) returns boolean language plpgsql stable set search_path='' as $$
declare
 m jsonb; f text; s text; t text:=split_part(k,'/',1);
 uid text:='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
 a text[]; j jsonb; fields text[]:=string_to_array('title notes start end created updated category status priority due time minutes estimate tags project link location color remind repeat interval unit days until files steps metric target measure rest members archived',' ');
begin
 if k='productGroup' then return v in ('open','closed'); end if;
 if k ~ '^nav/(Home|Planner|Tasks|Habits|Projects)$' then return v in ('visible','hidden','pinned'); end if;
 if k in ('recent','order','dashboard') then
  a:=string_to_array(v,',');
  if cardinality(a)<>(select count(distinct x) from unnest(a)x) then return false; end if;
  if k='dashboard' then return a <@ array['Schedule','Tasks','Priorities','Habits','Upcoming','Projects','Week','Actions']; end if;
  return a <@ array['Home','Planner','Tasks','Habits','Projects','Calendar','Categories','Personalization','Storage','Synchronization','Account','Navigation'] and
  case when k='order' then cardinality(a)=11 and not 'Navigation'=any(a) else cardinality(a) between 1 and 3 end;
 end if;
 if k ~ ('^(change|log)/'||uid||'/[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
  perform right(k,10)::date;
  if t='log' then return v ~ '^[0-9]+(\.[0-9]{1,3})?$' and v::numeric between 0 and 999999999; end if;
 elsif k ~ ('^(task|project|event|habit|routine)/'||uid||'$') then
  if v is null then return true; end if;
 else return false;
 end if;
 m:=v::jsonb;
 if jsonb_typeof(m) is distinct from 'object' then return false; end if;
 if t='change' then
  if m ?| array['id','kind','created','interval','repeat','until','days','unit'] then return false; end if;
 else
  if (m->>'id'=k and m->>'kind'=t and m ?& fields) is not true then return false; end if;
  if t in ('event','habit') and m->>'start'='' or m->>'repeat'<>'Never' and m->>'start'='' and m->>'due'='' then return false; end if;
 end if;
 for f,j in select * from jsonb_each(m) loop
 s:=m->>f;
 if s is null then return false; end if;
 if f in ('files','steps','members','days','rest') then
  if jsonb_typeof(j)<>'array' then return false; end if;
  if f in ('days','rest') and not j <@ '[0,1,2,3,4,5,6]'::jsonb then return false; end if;
  if f in ('files','members') and exists(select from jsonb_array_elements_text(j)x where x is null or x !~ (case when f='files' then '^file/' else '^habit/' end||uid||'$')) then return false; end if;
  if f='steps' and exists(select from jsonb_array_elements(j)x where (jsonb_typeof(x->'done')='boolean' and jsonb_typeof(x->'title')='string' and length(trim(x->>'title')) between 1 and 200 and jsonb_typeof(x->'date')='string' and (x->>'date'='' or (x->>'date')::date is not null)) is not true) then return false; end if;
 elsif f in ('skip','archived') then if jsonb_typeof(j)<>'boolean' then return false; end if;
 elsif f in ('minutes','estimate','target','interval') then
  if jsonb_typeof(j)<>'number' or s::numeric<=0 or s::numeric>999999999 or (f<>'target' and s !~ '^[0-9]+$') then return false; end if;
 elsif jsonb_typeof(j)<>'string' then return false;
 elsif f in ('start','end','until','due') then if s<>'' and s<>to_char(s::date,'YYYY-MM-DD') then return false; end if;
 elsif f in ('created','updated','remind') then if f<>'remind' or s<>'' then perform s::timestamp; end if;
 elsif f='time' then if s<>'' and s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
 elsif f='title' then if length(trim(s)) not between 1 and 200 then return false; end if;
 elsif f in ('project','category','link') then if s<>'' and s !~ ('^'||case when f='link' then '(project|task|habit|routine)' else f end||'/'||uid||'$') then return false; end if;
 elsif f='color' then if s !~ '^#[a-fA-F0-9]{6}$' then return false; end if;
 elsif f='status' then if s !~ '^(To do|In progress|Completed|Active|On hold|Archived)$' then return false; end if;
 elsif f='priority' then if s !~ '^(None|Low|Medium|High|Urgent)$' then return false; end if;
 elsif f='metric' then if s !~ '^(Binary|Quantity|Duration|Count|Weekly target)$' then return false; end if;
 elsif f='repeat' then if s !~ '^(Never|Daily|Weekly|Monthly|Yearly|Weekdays|Custom)$' then return false; end if;
 elsif f='unit' then if s !~ '^(Daily|Weekly|Monthly|Yearly|Weekdays)$' then return false; end if;
 elsif f not in ('id','kind','notes','tags','location','measure') then return false;
 end if;
 end loop;
 return true;
exception when others then return false;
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
    play_private.valid_setting(k,v,u) or play_private.product(k,v) or
    (k='week' and v in ('0','1')) or
    (k='zone' and exists(select from pg_timezone_names where name=v)) or
    (k ~ '^category/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' and (v is null or length(trim(v)) between 1 and 60))
   )) is not true or octet_length(mutation::text)>262144 then raise exception 'Invalid preference'; end if;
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
