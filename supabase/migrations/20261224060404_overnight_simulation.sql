create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Server-only opt-in. The installer sets the project endpoint and the member separately.
create schema if not exists lab_private;
revoke all on schema lab_private from public, anon, authenticated;
grant usage on schema lab_private to service_role;
create table lab_private.clock (
 user_id uuid primary key references public.lab_members on delete cascade,
 endpoint text not null check(endpoint ~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/company$'),
 enabled boolean not null default true,
 due timestamptz not null default now(),
 completed timestamptz, ticket uuid, claimed boolean not null default false,
 issued timestamptz, attempts int not null default 0, request_id bigint
);
alter table lab_private.clock enable row level security;
grant select,update on lab_private.clock to service_role;

create function lab_private.next_slot(t timestamptz) returns timestamptz
language sql stable set search_path='' as $$
 with localtime_il as (select date_trunc('hour',t at time zone 'Asia/Jerusalem')+interval '1 hour' as h)
 select (case when extract(hour from h) between 7 and 21
              then date_trunc('day',h)+interval '22 hours' else h end) at time zone 'Asia/Jerusalem'
 from localtime_il
$$;

-- Use one-time random tickets instead of putting a privileged key into cron or HTTP logs.
create function lab_private.wake() returns void language plpgsql set search_path='' as $$
declare r lab_private.clock; nonce uuid; rid bigint;
begin
 for r in select * from lab_private.clock where enabled and due<=now()
  and (issued is null or issued<now()-interval '4 minutes') limit 5 for update skip locked
 loop
  if r.attempts>=3 then
   update lab_private.clock set due=lab_private.next_slot(now()),ticket=null,attempts=0 where user_id=r.user_id;
   continue;
  end if;
  nonce:=gen_random_uuid();
  select net.http_post(url:=r.endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-lab-ticket',nonce::text),body:='{}'::jsonb,timeout_milliseconds:=30000) into rid;
  update lab_private.clock set ticket=nonce,claimed=false,issued=now(),attempts=attempts+1,request_id=rid where user_id=r.user_id;
 end loop;
end $$;
revoke all on function lab_private.wake() from public,anon,authenticated;

create function public.lab_claim(nonce uuid) returns uuid language sql set search_path='' as $$
 update lab_private.clock set claimed=true where enabled and ticket=nonce and not claimed
 and issued>now()-interval '2 minutes' and due<=now() returning user_id
$$;

create function public.lab_tick(actor uuid,nonce uuid,expected integer,required_role text,payload jsonb,entry jsonb)
returns integer language plpgsql set search_path='' as $$
begin
 update lab_private.clock set ticket=null,completed=now(),attempts=0,due=lab_private.next_slot(now())
 where user_id=actor and enabled and ticket=nonce and claimed and issued>now()-interval '3 minutes';
 if not found then raise exception 'stale job'; end if;
 return public.lab_commit(actor,expected,required_role,payload,entry);
end $$;

create function public.lab_clock(actor uuid,setting boolean default null) returns jsonb language plpgsql set search_path='' as $$
begin
 if setting is not null then
  update lab_private.clock set enabled=setting,ticket=null,attempts=0,due=lab_private.next_slot(now())
  where user_id=actor and enabled<>setting;
 end if;
 return (select jsonb_build_object('enabled',enabled,'due',due,'last',completed,'attempts',attempts)
 from lab_private.clock where user_id=actor);
end $$;
revoke all on function public.lab_clock(uuid,boolean),public.lab_claim(uuid),public.lab_tick(uuid,uuid,integer,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.lab_clock(uuid,boolean),public.lab_claim(uuid),public.lab_tick(uuid,uuid,integer,text,jsonb,jsonb) to service_role;
select cron.schedule('vicarius-night','*/5 * * * *','select lab_private.wake()');
