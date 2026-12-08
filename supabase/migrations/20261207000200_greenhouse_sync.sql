begin;
set local search_path=pg_catalog,extensions,public;
alter table public.jobs alter column work_mode drop not null, alter column posted_at drop not null,
 add column active boolean not null default true, add column last_seen_at timestamptz,
 add column source_updated_at timestamptz, add column source_hash text;
create table public.board_syncs(board text not null, started_at timestamptz not null, fetched integer not null, primary key(board,started_at));
alter table public.board_syncs enable row level security;
revoke all on public.board_syncs from public,anon,authenticated,service_role;

-- Restricted RPC can mutate only provider-owned rows in this board namespace.
create function public.sync_greenhouse(p_board text,p_started timestamptz,p_total integer,p_seen text[],p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare src text:='greenhouse:'||p_board; n integer:=0; u integer:=0; c integer:=0; j record; previous public.jobs%rowtype;
begin
 if p_board !~ '^[a-z0-9_-]+$' or p_total is null or p_seen is null or p_rows is null
 or cardinality(p_seen)<>p_total or (select count(distinct x) from unnest(p_seen)x)<>p_total then raise exception 'Incomplete snapshot'; end if;
 perform pg_advisory_xact_lock(hashtextextended(src,0));
 if exists(select 1 from public.board_syncs where board=p_board and started_at>=p_started) then raise exception 'Superseded snapshot'; end if;
 for j in select * from jsonb_to_recordset(p_rows) as t(id text,title text,company text,description text,url text,location text,mode text,skills text[],experience numeric,grad smallint,updated timestamptz,hash text) loop
 if not(j.id=any(p_seen)) then raise exception 'Unobserved job'; end if;
 select * into previous from public.jobs where source=src and source_job_id=j.id;
 if not found then
 insert into public.jobs(source,source_job_id,title,company,description,canonical_url,location,work_mode,required_skills,min_experience_years,graduation_year_min,graduation_year_max,source_updated_at,source_hash,last_seen_at)
 values(src,j.id,j.title,j.company,j.description,j.url,j.location,j.mode,j.skills,j.experience,j.grad,j.grad,j.updated,j.hash,p_started);
 n:=n+1;
 elsif not previous.is_synthetic and (previous.source_hash is distinct from j.hash or not previous.active) then
 update public.jobs set title=j.title,company=j.company,description=j.description,canonical_url=j.url,location=j.location,work_mode=j.mode,required_skills=j.skills,min_experience_years=j.experience,graduation_year_min=j.grad,graduation_year_max=j.grad,source_updated_at=j.updated,source_hash=j.hash,active=true where id=previous.id;
 u:=u+1;
 end if;
 end loop;
 update public.jobs set last_seen_at=p_started where source=src and not is_synthetic and source_job_id=any(p_seen);
 update public.jobs set active=false where source=src and not is_synthetic and active and not(source_job_id=any(p_seen));
 get diagnostics c=row_count;
 insert into public.board_syncs values(p_board,p_started,p_total);
 return jsonb_build_object('inserted',n,'updated',u,'unchanged',jsonb_array_length(p_rows)-n-u,'closed',c);
end $$;
revoke all on function public.sync_greenhouse(text,timestamptz,integer,text[],jsonb) from public,anon,authenticated;
grant execute on function public.sync_greenhouse(text,timestamptz,integer,text[],jsonb) to service_role;
create or replace function public.search_job_candidates(
  p_query text, p_mode text, p_filters jsonb, p_pool integer,
  p_embedding vector, p_model text, p_config text
) returns table (method text, job jsonb, relevance double precision)
language sql stable security invoker set search_path = pg_catalog, extensions, public as $$
  -- Convert parser-produced lexemes to an OR query for natural-language input.
  with terms as (
    select string_agg(array_to_tsvector(array[term])::text, ' | ')::tsquery as query
    from unnest(tsvector_to_array(public.job_search_vector(p_query, '{}', ''))) as term
  ), eligible as not materialized (
    select j.* from public.jobs j
    where j.active and j.is_synthetic = (coalesce(p_filters->>'dataset','real')='synthetic') and (j.expires_at is null or j.expires_at > statement_timestamp())
      and (not coalesce((p_filters->>'requireKnownExpiry')::boolean, false) or j.expires_at is not null)
      and (not (p_filters ? 'workMode') or j.work_mode = p_filters->>'workMode')
      and (not (p_filters ? 'location') or strpos(lower(j.location), lower(p_filters->>'location')) > 0)
      and (not (p_filters ? 'country') or case when j.work_mode = 'remote' then
        (p_filters->>'country') = any(j.remote_countries)
        else upper(substring(j.location from ',[[:space:]]*([A-Za-z]{2})[[:space:]]*$')) = p_filters->>'country' end)
      and (not (p_filters ? 'minSalary') or (j.salary_currency = p_filters->>'currency'
        and j.salary_min >= (p_filters->>'minSalary')::integer))
      and (not (p_filters ? 'experienceYears') or (
        num_nonnulls(j.min_experience_years, j.max_experience_years) > 0
        and (j.min_experience_years is null or j.min_experience_years <= (p_filters->>'experienceYears')::numeric)
        and (j.max_experience_years is null or j.max_experience_years >= (p_filters->>'experienceYears')::numeric)))
      and (not (p_filters ? 'graduationYear') or (
        num_nonnulls(j.graduation_year_min, j.graduation_year_max) > 0
        and (j.graduation_year_min is null or j.graduation_year_min <= (p_filters->>'graduationYear')::integer)
        and (j.graduation_year_max is null or j.graduation_year_max >= (p_filters->>'graduationYear')::integer)))
      and not exists (select 1 from jsonb_array_elements_text(p_filters->'requiredSkills') r(skill)
        where not exists (select 1 from unnest(j.required_skills) s(skill) where lower(trim(s.skill)) = lower(trim(r.skill))))
      and (coalesce(jsonb_array_length(p_filters->'excludedSkills'), 0) = 0 or (
        exists (select 1 from unnest(j.required_skills) s(skill) where trim(s.skill) <> '')
        and not exists (select 1 from jsonb_array_elements_text(p_filters->'excludedSkills') x(skill)
          join unnest(j.required_skills) s(skill) on lower(trim(s.skill)) = lower(trim(x.skill)))))
  ), keyword as (
    select j.id, ts_rank(j.search_vector,t.query)::float8 as score
    from eligible j cross join terms t
    where p_mode in ('keyword','hybrid') and j.search_vector @@ t.query
    order by score desc, j.id limit least(greatest(p_pool,1),100)
  ), semantic as (
    select j.id, 1 - (j.embedding <=> p_embedding) as score
    from eligible j
    where p_mode in ('semantic','hybrid') and p_embedding is not null
      and j.embedding_current and j.embedding is not null
      and j.embedding_model = p_model and j.embedding_config = p_config
    order by j.embedding <=> p_embedding, j.id limit least(greatest(p_pool,1),100)
  ), candidates as (
    select 'keyword' as channel, * from keyword
    union all select 'semantic', * from semantic
  )
  select c.channel, jsonb_build_object(
    'id', j.id, 'title', j.title, 'company', j.company, 'description', j.description,
    'requiredSkills', j.required_skills, 'location', j.location, 'workMode', j.work_mode,
    'remoteCountries', j.remote_countries, 'salaryMin', j.salary_min, 'salaryMax', j.salary_max,
    'currency', j.salary_currency, 'experienceMin', j.min_experience_years,
    'experienceMax', j.max_experience_years, 'graduationYearMin', j.graduation_year_min,
    'graduationYearMax', j.graduation_year_max, 'expiresAt', j.expires_at,
    'source',j.source,'canonicalUrl',j.canonical_url,'isSynthetic', j.is_synthetic), c.score
  from candidates c join public.jobs j on j.id = c.id
  order by c.channel, c.score desc, j.id
$$;

notify pgrst,'reload schema';
commit;
