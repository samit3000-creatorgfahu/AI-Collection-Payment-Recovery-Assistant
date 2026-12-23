-- Isolated synthetic accounts. Provision a member only after verifying their Auth user ID.
create table public.lab_members (
 user_id uuid primary key references auth.users on delete cascade,
 authority text not null check (authority in ('collector','manager','finance','admin'))
);
create table public.lab_runs (
 user_id uuid primary key references public.lab_members on delete cascade,
 revision integer not null default 1 check (revision>0),
 snapshot jsonb not null check (snapshot->>'scenario'='simulation:company' and snapshot ? 'simulation'),
 updated_at timestamptz not null default now()
);
create table public.lab_audit (
 user_id uuid references public.lab_members on delete cascade,
 revision integer not null,
 event jsonb not null, created_at timestamptz default now(), primary key(user_id,revision)
);
alter table public.lab_members enable row level security;
alter table public.lab_runs enable row level security;
alter table public.lab_audit enable row level security;
revoke all on public.lab_members,public.lab_runs,public.lab_audit from public,anon,authenticated;
grant select on public.lab_members,public.lab_runs,public.lab_audit to service_role;
create function public.lab_commit(actor uuid,expected integer,required_role text,payload jsonb,entry jsonb)
returns integer language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.lab_members where user_id=actor and authority=required_role for update) then raise exception 'unauthorized'; end if;
 if expected=0 then
 insert into public.lab_runs(user_id,snapshot) values(actor,payload);
 else
 update public.lab_runs set snapshot=payload,revision=revision+1,updated_at=now() where user_id=actor and revision=expected;
 if not found then raise exception 'stale'; end if;
 end if;
 insert into public.lab_audit(user_id,revision,event)values(actor,expected+1,entry);
 return expected+1;
end; $$;
revoke all on function public.lab_commit(uuid,integer,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.lab_commit(uuid,integer,text,jsonb,jsonb) to service_role;
