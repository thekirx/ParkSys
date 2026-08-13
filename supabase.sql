create table if not exists public.parking_slots (
 id bigint primary key,
 slot_name text not null,
 status text not null default 'available' check (status in ('available','occupied')),
 distance_cm double precision,
 last_updated timestamptz not null default now()
);

create or replace function public.set_parking_slot_last_updated()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.last_updated = now();
  return new;
end;
$$;

drop trigger if exists parking_slots_set_last_updated on public.parking_slots;
create trigger parking_slots_set_last_updated
before update on public.parking_slots
for each row execute function public.set_parking_slot_last_updated();

insert into public.parking_slots(id,slot_name,status,distance_cm) values
(1,'Slot 1','available',null)
on conflict(id) do nothing;

-- Safe one-time/idempotent cleanup for projects created by the old two-slot setup.
delete from public.parking_slots where id = 2;
alter table public.parking_slots enable row level security;

revoke all on table public.parking_slots from anon, authenticated;
grant usage on schema public to anon;
grant select on table public.parking_slots to anon;

drop policy if exists "Anyone can view parking status" on public.parking_slots;
create policy "Anyone can view parking status" on public.parking_slots
for select to anon using (true);

-- Intentionally no browser mutation policy. The service role is used only inside
-- the token-protected device-update Edge Function and is never sent to a client.
