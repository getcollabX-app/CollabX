-- Enforce the creator's booking master switch at the authoritative write path.
-- Safe to re-run in the Supabase SQL editor.
begin;

alter table public.creator_listings
  alter column accept_bookings set default true;

create or replace function public.create_booking_request(
  p_creator_id uuid,
  p_conversation_id uuid,
  p_date date,
  p_time text,
  p_end_time text default null,
  p_location text default null,
  p_duration text default null,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  a uuid:=auth.uid();
  r public.booking_requests;
  body jsonb;
  accepts_bookings boolean;
  audience_enabled boolean;
  booker_type text;
begin
  if a is null or p_creator_id=a or p_date is null or nullif(btrim(p_time),'') is null then
    raise exception 'Invalid booking request';
  end if;

  select p.user_type into booker_type
    from public.profiles p
   where p.id=a;

  select
    coalesce(cl.accept_bookings, true) and coalesce(cl.booking_audience, 'all') <> 'none',
    case
      when booker_type='studio' then coalesce(cl.agency_bookings_enabled, true)
      when booker_type in ('creator','verified_creator') then coalesce(cl.creator_bookings_enabled, true)
      else coalesce(cl.fan_meetup_bookings_enabled, true)
    end
    into accepts_bookings,audience_enabled
    from public.creator_listings cl
   where cl.profile_id=p_creator_id;

  -- Profiles without a listing retain the product default: bookings enabled.
  if not found then
    accepts_bookings:=true;
    audience_enabled:=true;
  end if;

  if not coalesce(accepts_bookings,false) or not coalesce(audience_enabled,false) then
    raise exception 'This creator is not accepting bookings';
  end if;

  if not exists(
    select 1
      from public.conversations c
     where c.id=p_conversation_id
       and ((c.participant_1=a and c.participant_2=p_creator_id)
         or (c.participant_2=a and c.participant_1=p_creator_id))
  ) then
    raise exception 'Conversation does not match participants';
  end if;

  insert into public.booking_requests(booker_id,creator_id,conversation_id,date,time,end_time,location,duration,notes,amount,status)
  values(a,p_creator_id,p_conversation_id,p_date,p_time,nullif(btrim(p_end_time),''),nullif(btrim(p_location),''),nullif(btrim(p_duration),''),nullif(btrim(p_notes),''),0,'pending')
  returning * into r;

  insert into public.booking_offers(booking_request_id,offered_by,amount,date,time,end_time,location,duration,notes)
  values(r.id,a,0,r.date,r.time,r.end_time,r.location,r.duration,r.notes);

  body:=jsonb_build_object('date',r.date,'time',r.time,'end_time',r.end_time,'location',r.location,'notes',r.notes,'amount',r.amount);
  insert into public.messages(conversation_id,sender_id,content,message_type,booking_request_id,is_ghost)
  values(r.conversation_id,a,body::text,'booking_request',r.id,false);
  return to_jsonb(r);
end $$;

revoke all on function public.create_booking_request(uuid,uuid,date,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.create_booking_request(uuid,uuid,date,text,text,text,text,text) to authenticated;

commit;
