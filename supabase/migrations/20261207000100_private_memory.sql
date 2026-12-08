begin;
alter table public.user_profiles
  add column required_technologies text[] not null default '{}',
  add column excluded_technologies text[] not null default '{}';
alter table public.messages add column job_ids uuid[] not null default '{}';

grant select, insert (user_id), update (skills, experience_years, graduation_year,
  preferred_roles, preferred_locations, preferred_work_modes, target_salary_min,
  target_salary_currency, required_technologies, excluded_technologies)
  on public.user_profiles to service_role;
grant select, insert (user_id,title) on public.conversations to service_role;
grant select, insert (conversation_id,role,content,job_ids) on public.messages to service_role;
grant usage on sequence public.messages_id_seq to service_role;
grant select, insert (user_id,job_id,preference), update (preference), delete
  on public.job_feedback to service_role;

-- A pair commits only if the model answered the latest turn of this owned thread.
create function public.append_demo_turn(p_owner uuid, p_conversation uuid, p_after bigint,
  p_user_text text, p_answer text, p_jobs uuid[]) returns text
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if not exists (select 1 from public.conversations where id=p_conversation and user_id=p_owner)
    then return 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_conversation::text, 0));
  if coalesce((select max(id) from public.messages where conversation_id=p_conversation),0) <> p_after
    then return 'conflict'; end if;
  insert into public.messages(conversation_id,role,content,job_ids) values
    (p_conversation,'user',p_user_text,'{}'), (p_conversation,'assistant',p_answer,p_jobs);
  return 'saved';
end;
$$;
revoke all on function public.append_demo_turn(uuid,uuid,bigint,text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.append_demo_turn(uuid,uuid,bigint,text,text,uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
