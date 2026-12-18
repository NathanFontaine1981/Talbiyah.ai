-- Hard booking gate (ruling 2026-12-03): an approved-but-unsigned teacher can
-- never be bookable. A teacher who is approved without having signed the teacher
-- agreement is forced to is_accepting_bookings = false at the data layer, so no
-- UI, edge function, or direct call can make them bookable until they sign.
--
-- GO-FORWARD ONLY: the gate is applied on the transition INTO 'approved'. Teachers
-- already approved before this migration are grandfathered (flag stays false) and
-- keep their current bookability; their signatures are chased separately.
--
-- Idempotent (safe to re-run). Applied to the live DB on 2026-12-06 via the SQL
-- editor per the project's manual-migration practice; committed here for the record.

alter table public.teacher_profiles
  add column if not exists bookings_gated_until_signed boolean not null default false;

create or replace function public.enforce_teacher_booking_gate()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  -- Mark newly-approved-but-unsigned teachers as gated. Fires only on the
  -- transition INTO 'approved', so existing approved teachers are never
  -- retroactively gated (grandfathered).
  if new.status = 'approved' and new.agreement_accepted_at is null
     and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    new.bookings_gated_until_signed := true;
  end if;

  -- Signing the agreement lifts the gate permanently.
  if new.agreement_accepted_at is not null then
    new.bookings_gated_until_signed := false;
  end if;

  -- While gated and still unsigned, force not-bookable regardless of what any
  -- UI or edge function tries to write.
  if new.bookings_gated_until_signed and new.agreement_accepted_at is null then
    new.is_accepting_bookings := false;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_teacher_booking_gate on public.teacher_profiles;
create trigger trg_enforce_teacher_booking_gate
  before insert or update on public.teacher_profiles
  for each row execute function public.enforce_teacher_booking_gate();

-- Flag the one new approved-but-unsigned teacher (Muhibullah, approved 2026-11-30
-- without a signed agreement). The established unsigned teachers are intentionally
-- left ungated (grandfathered).
update public.teacher_profiles
  set bookings_gated_until_signed = true
  where status = 'approved' and agreement_accepted_at is null
    and id = '6fcf4681-3dff-4207-8ed7-e1f4eb979857';
