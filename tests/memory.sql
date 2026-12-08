-- Disposable migrated database; all fixtures roll back.
begin;
insert into auth.users(id) values ('31aa0000-0000-4000-8000-000000000001'),('31aa0000-0000-4000-8000-000000000002');
set local role service_role;
do $$
declare
  a uuid := '31aa0000-0000-4000-8000-000000000001';
  b uuid := '31aa0000-0000-4000-8000-000000000002';
  thread uuid;
  listing uuid;
  saved text;
begin
  insert into public.user_profiles(user_id) values(a),(b);
  update public.user_profiles set graduation_year=2027,excluded_technologies=array['Java'] where user_id=a;
  update public.user_profiles set preferred_roles=array['backend'] where user_id=a;
  if not exists(select 1 from public.user_profiles where user_id=a and graduation_year=2027 and excluded_technologies=array['Java']) then
    raise exception 'partial update lost preferences'; end if;
  update public.user_profiles set graduation_year=null,excluded_technologies='{}' where user_id=a;
  if not exists(select 1 from public.user_profiles where user_id=a and graduation_year is null and excluded_technologies='{}' and preferred_roles=array['backend']) then
    raise exception 'explicit removal failed'; end if;
  insert into public.conversations(user_id,title) values(a,'test') returning id into thread;
  if public.append_demo_turn(b,thread,0,'wrong owner','wrong owner','{}') <> 'not_found' then raise exception 'foreign write'; end if;
  if exists(select 1 from public.conversations where id=thread and user_id=b) then raise exception 'foreign conversation visible'; end if;
  saved:=public.append_demo_turn(a,thread,0,'first','second','{}');
  if saved <> 'saved' then raise exception 'owned write failed'; end if;
  if public.append_demo_turn(a,thread,0,'stale','answer','{}') <> 'conflict' then raise exception 'stale turn accepted'; end if;
  if (select array_agg(content order by id) from public.messages where conversation_id=thread) <> array['first','second'] then
    raise exception 'message order or atomicity failed'; end if;
  select id into strict listing from public.jobs limit 1;
  insert into public.job_feedback(user_id,job_id,preference) values(a,listing,'interested');
  begin
    insert into public.job_feedback(user_id,job_id,preference) values(a,listing,'not_interested');
    raise exception 'duplicate feedback'; exception when unique_violation then null;
  end;
  update public.job_feedback set preference='not_interested' where user_id=a and job_id=listing;
  if not exists(select 1 from public.job_feedback where user_id=a and job_id=listing and preference='not_interested') then
    raise exception 'feedback not updated'; end if;
  delete from public.job_feedback where user_id=a and job_id=listing;
  if exists(select 1 from public.job_feedback where user_id=a and job_id=listing) then raise exception 'neutral removal failed'; end if;
  if has_table_privilege('authenticated','public.messages','SELECT') or has_table_privilege('anon','public.user_profiles','SELECT')
    or has_function_privilege('authenticated','public.append_demo_turn(uuid,uuid,bigint,text,text,uuid[])','EXECUTE') then
    raise exception 'public memory privileges'; end if;
end $$;
rollback;
