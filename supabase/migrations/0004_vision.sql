-- Extend the existing owner-scoped feed. Apply after 0003.
create or replace function play_private.vision(k text,v text) returns boolean language plpgsql stable set search_path='' as $$
declare
 uid text:='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
 kind text:=split_part(k,'/',1);
 fields jsonb:='{
 "goal": {
  "area": "area",
  "start": "date",
  "end": "date",
  "status": "Active|On hold|Completed|Archived",
  "completed": "date",
  "manual": "0:100",
  "milestones": "steps"
 },
 "challenge": {
  "start": "date",
  "end": "date",
  "status": "Active|Paused|Completed|Archived"
 },
 "area": {
  "rank": "-999999:999999",
  "archived": "bool"
 },
 "rating": {
  "area": "area",
  "date": "date",
  "goal": "goal",
  "score": "1:10",
  "importance": "1:10"
 },
 "board": {
  "layout": "Free|Grid",
  "scope": "General|Annual|Category",
  "year": "1900:2200",
  "area": "area",
  "archived": "bool",
  "color": "color"
 },
 "tile": {
  "board": "board",
  "format": "Quote|Affirmation|Text|Image",
  "file": "file",
  "goal": "goal",
  "x": "0:100",
  "y": "0:100",
  "w": "12:100",
  "h": "10:100",
  "layer": "-999999:999999",
  "color": "color"
 },
 "bucket": {
  "area": "area",
  "cover": "file",
  "priority": "None|Low|Medium|High|Urgent",
  "end": "date",
  "cost": "cost",
  "currency": "currency",
  "status": "Planned|Completed|Archived",
  "completed": "date",
  "memories": "text",
  "photos": "files",
  "goal": "goal"
 },
 "plan": {
  "year": "1900:2200",
  "goals": "goals",
  "quarters": "quarters",
  "dates": "dates",
  "achievements": "text"
 },
 "review": {
  "start": "date",
  "end": "date",
  "period": "Weekly|Monthly|Quarterly|Annual",
  "answers": "answers",
  "snapshot": "summary"
 }
}'::jsonb->kind;
 m jsonb; a text[]; f text; rule text; s text; j jsonb; z jsonb;
begin
 if k='visionGroup' then return v in ('open','closed'); end if;
 if k ~ '^nav/(Weekly Reset|Your Year|Life Wheel|Vision Board|Goals|Bucket List|Challenges)$' then return v in ('visible','hidden','pinned'); end if;
 if k in ('dashboard','order','recent') then
 a:=string_to_array(v,',');
 if cardinality(a)<>(select count(distinct x) from unnest(a)x) then return false; end if;
 if k='dashboard' then return a <@ array['Schedule','Tasks','Priorities','Habits','Upcoming','Projects','Week','Actions','Goals','Challenges','Vision Board']; end if;
 return a <@ array['Home','Planner','Tasks','Habits','Projects','Calendar','Categories','Personalization','Storage','Synchronization','Account','Navigation','Weekly Reset','Your Year','Life Wheel','Vision Board','Goals','Bucket List','Challenges'] and
 case when k='order' then cardinality(a)=18 and not 'Navigation'=any(a) else cardinality(a) between 1 and 3 end;
 end if;
 if k ~ ('^check/'||uid||'/[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
 perform right(k,10)::date; return v in ('0','1');
 end if;
 if fields is null or k !~ ('^'||kind||'/'||uid||'$') then return false; end if;
 if v is null then return true; end if;
 m:=v::jsonb;
 fields:=fields||'{"id":"text","kind":"text","title":"text","notes":"text","created":"stamp","updated":"stamp"}'::jsonb;
 if (jsonb_typeof(m)='object' and m->>'id'=k and m->>'kind'=kind and length(trim(m->>'title')) between 1 and 200 and m ?& array(select jsonb_object_keys(fields))) is not true then return false; end if;
 for f,j in select * from jsonb_each(m) loop
 rule:=fields->>f; s:=m->>f;
 if rule is null or s is null then return false; end if;
 if rule like '%:%' then
 if jsonb_typeof(j)<>'number' or s !~ '^-?[0-9]+$' or s::integer not between split_part(rule,':',1)::int and split_part(rule,':',2)::int then return false; end if;
 elsif rule='bool' then if jsonb_typeof(j)<>'boolean' then return false; end if;
 elsif rule in ('files','goals','steps','dates','summary','answers','quarters') then
 if jsonb_typeof(j)<>'array' then return false; end if;
 if rule='quarters' and jsonb_array_length(j)<>4 then return false; end if;
 for z in select * from jsonb_array_elements(j) loop
 if rule in ('steps','dates') then
 if (jsonb_typeof(z->'title')='string' and length(trim(z->>'title')) between 1 and 200 and z->>'id' ~ ('^'||uid||'$')) is not true then return false; end if;
 if rule='steps' then
 if (jsonb_typeof(z->'notes')='string' and jsonb_typeof(z->'due')='string' and jsonb_typeof(z->'history')='array') is not true then return false; end if;
 perform nullif(z->>'due','')::date;
 if exists(select from jsonb_array_elements_text(z->'history') h where h is null or h::timestamptz is null) then return false; end if;
 else
 if (z->>'type' in ('Milestone','Important date') and (z->>'date')::date is not null) is not true then return false; end if;
 end if;
 elsif jsonb_typeof(z)<>'string' then return false;
 elsif rule in ('files','goals') and (z#>>'{}') !~ ('^'||left(rule,-1)||'/'||uid||'$') then return false;
 end if;
 end loop;
 elsif jsonb_typeof(j)<>'string' then return false;
 elsif rule like '%|%' then if not s=any(string_to_array(rule,'|')) then return false; end if;
 elsif rule='date' then if s<>'' and s<>to_char(s::date,'YYYY-MM-DD') then return false; end if;
 elsif rule='stamp' then perform s::timestamptz;
 elsif rule='cost' then if s<>'' and s !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then return false; end if;
 elsif rule='currency' then if s !~ '^[A-Z]{3}$' then return false; end if;
 elsif rule='color' then if s !~ '^#[0-9a-fA-F]{6}$' then return false; end if;
 elsif rule in ('file','board','goal','area') and s<>'' and s !~ ('^'||rule||'/'||uid||'$') then return false;
 end if;
 end loop;
 if kind in ('review','challenge') and (m->>'start'='' or m->>'end'='' or m->>'end'<m->>'start') then return false; end if;
 if kind='rating' and (m->>'area'='' or m->>'date'='') then return false; end if;
 if kind='tile' and (m->>'board'='' or (m->>'format'='Image' and m->>'file'='')) then return false; end if;
 return true;
exception when others then return false;
end $$;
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
 elsif f in ('start','end','until','due','completedOn') then if s<>'' and s<>to_char(s::date,'YYYY-MM-DD') then return false; end if;
 elsif f in ('created','updated','remind') then if f<>'remind' or s<>'' then perform s::timestamp; end if;
 elsif f='time' then if s<>'' and s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
 elsif f='title' then if length(trim(s)) not between 1 and 200 then return false; end if;
 elsif f in ('project','category','link','goal') then if s<>'' and s !~ ('^'||case when f='link' then '(project|task|habit|routine|goal|challenge|bucket)' else f end||'/'||uid||'$') then return false; end if;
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
    play_private.valid_setting(k,v,u) or play_private.vision(k,v) or play_private.product(k,v) or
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
