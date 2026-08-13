create table if not exists public.parking_slots (
 id bigint primary key,
 slot_name text not null,
 status text not null default 'available' check (status in ('available','occupied')),
 distance_cm double precision,
 last_updated timestamptz not null default now()
);
insert into public.parking_slots(id,slot_name,status,distance_cm) values
(1,'Slot 1','available',null),(2,'Slot 2','available',null)
on conflict(id) do nothing;
alter table public.parking_slots enable row level security;
drop policy if exists "Anyone can view parking status" on public.parking_slots;
create policy "Anyone can view parking status" on public.parking_slots
for select to anon using (true);
-- Intentionally no anonymous UPDATE policy. Use a protected device-write path.
