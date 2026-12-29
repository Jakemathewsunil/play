-- Incremental support for Money > Debts, after 0006. Safe to run more than once.
-- Adds rules for debtor/ and debt/ records. No table or saved record is changed.
begin;
create or replace function play_private.debts(k text,v text) returns boolean language plpgsql stable set search_path='' as $$
declare
 t text:=split_part(k,'/',1); x jsonb; a text; c text;
 uid text:='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
 fields text[];
begin
 if k is null or k !~ ('^(debtor|debt)/'||uid||'$') then return false; end if;
 if v is null then return true; end if;
 x:=v::jsonb;
 fields:=case when t='debtor' then array['id','title','created']
  else array['id','person','by','move','amount','currency','date','title','text','created'] end;
 if (jsonb_typeof(x)='object' and x->>'id'=k and x ?& fields) is not true then return false; end if;
 if exists(select from jsonb_each(x) e where not e.key=any(fields) or jsonb_typeof(e.value)<>'string') then return false; end if;
 perform (x->>'created')::timestamptz;
 if t='debtor' then return length(trim(x->>'title')) between 1 and 200; end if;
 a:=x->>'amount'; c:=x->>'currency';
 if x->>'person' !~ ('^debtor/'||uid||'$') or x->>'by' not in ('me','them') or x->>'move' not in ('owes','paid')
  or length(x->>'title')>200 or length(x->>'text')>1000 or c !~ '^[A-Z]{3}$'
  or x->>'date'<>to_char((x->>'date')::date,'YYYY-MM-DD')
  or a !~ '^[0-9]{1,14}([.][0-9]{1,4})?$' then return false; end if;
 return a::numeric>0 and length(split_part(a,'.',2)) <= (case
  when c in ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF') then 0
  when c in ('BHD','IQD','JOD','KWD','LYD','OMR','TND') then 3
  when c in ('CLF','UYW') then 4 else 2 end);
exception when others then return false;
end $$;
revoke all on function play_private.debts(text,text) from public,anon,authenticated;
-- The same play_sync as 0006, with the debts check added.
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
    play_private.debts(k,v) or play_private.knowledge(k,v) or play_private.valid_setting(k,v,u) or play_private.lifestyle(k,v) or play_private.vision(k,v) or play_private.product(k,v) or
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
commit;
