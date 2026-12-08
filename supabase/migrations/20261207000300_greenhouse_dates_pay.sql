begin;
create or replace function public.sync_greenhouse(p_board text,p_started timestamptz,p_total integer,p_seen text[],p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare src text:='greenhouse:'||p_board; n integer:=0; u integer:=0; c integer:=0; j record; previous public.jobs%rowtype;
begin
 if p_board !~ '^[a-z0-9_-]+$' or p_total is null or p_seen is null or p_rows is null
 or cardinality(p_seen)<>p_total or (select count(distinct x) from unnest(p_seen)x)<>p_total then raise exception 'Incomplete snapshot'; end if;
 perform pg_advisory_xact_lock(hashtextextended(src,0));
 if exists(select 1 from public.board_syncs where board=p_board and started_at>=p_started) then raise exception 'Superseded snapshot'; end if;
 for j in select * from jsonb_to_recordset(p_rows) as t(id text,title text,company text,description text,url text,location text,mode text,skills text[],experience numeric,grad smallint,updated timestamptz,posted timestamptz,expiry timestamptz,sal_min integer,sal_max integer,currency text,hash text) loop
 if not(j.id=any(p_seen)) then raise exception 'Unobserved job'; end if;
 select * into previous from public.jobs where source=src and source_job_id=j.id;
 if not found then
 insert into public.jobs(source,source_job_id,title,company,description,canonical_url,location,work_mode,required_skills,min_experience_years,graduation_year_min,graduation_year_max,source_updated_at,source_hash,last_seen_at,posted_at,expires_at,salary_min,salary_max,salary_currency)
 values(src,j.id,j.title,j.company,j.description,j.url,j.location,j.mode,j.skills,j.experience,j.grad,j.grad,j.updated,j.hash,p_started,j.posted,j.expiry,j.sal_min,j.sal_max,j.currency);
 n:=n+1;
 elsif not previous.is_synthetic and (previous.source_hash is distinct from j.hash or not previous.active) then
 update public.jobs set title=j.title,company=j.company,description=j.description,canonical_url=j.url,location=j.location,work_mode=j.mode,required_skills=j.skills,min_experience_years=j.experience,graduation_year_min=j.grad,graduation_year_max=j.grad,source_updated_at=j.updated,source_hash=j.hash,posted_at=j.posted,expires_at=j.expiry,salary_min=j.sal_min,salary_max=j.sal_max,salary_currency=j.currency,active=true where id=previous.id;
 u:=u+1;
 end if;
 end loop;
 update public.jobs set last_seen_at=p_started where source=src and not is_synthetic and source_job_id=any(p_seen);
 update public.jobs set active=false where source=src and not is_synthetic and active and not(source_job_id=any(p_seen));
 get diagnostics c=row_count;
 insert into public.board_syncs values(p_board,p_started,p_total);
 return jsonb_build_object('inserted',n,'updated',u,'unchanged',jsonb_array_length(p_rows)-n-u,'closed',c);
end $$;
commit;
