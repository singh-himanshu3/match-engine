begin;
set local search_path = pg_catalog, extensions, public;

-- Existing vectors need a one-time hash check by the Phase 2 CLI.
alter table public.jobs add column embedding_current boolean not null default false;
grant update (embedding_current) on public.jobs to service_role;

create function public.invalidate_job_search_embedding() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.embedding_current := false;
  return new;
end;
$$;
create trigger invalidate_job_search_embedding
before update of title, company, description, required_skills on public.jobs
for each row when ((old.title, old.company, old.description, old.required_skills)
  is distinct from (new.title, new.company, new.description, new.required_skills))
execute function public.invalidate_job_search_embedding();

-- These substitutions keep C, C++ and C# distinct in the English parser.
create function public.job_search_vector(title text, skills text[], description text)
returns tsvector language sql immutable parallel safe set search_path = pg_catalog as $$
  select setweight(to_tsvector('english', replace(replace(lower(title),'c++','cplusplus'),'c#','csharp')), 'A')
      || setweight(to_tsvector('english', replace(replace(lower(array_to_string(skills,' ')),'c++','cplusplus'),'c#','csharp')), 'A')
      || setweight(to_tsvector('english', replace(replace(lower(description),'c++','cplusplus'),'c#','csharp')), 'D')
$$;

alter table public.jobs add column search_vector tsvector generated always as
  (public.job_search_vector(title, required_skills, description)) stored;
create index jobs_search_vector_gin on public.jobs using gin (search_vector);

create function public.search_job_candidates(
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
    where (j.expires_at is null or j.expires_at > statement_timestamp())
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
    'isSynthetic', j.is_synthetic), c.score
  from candidates c join public.jobs j on j.id = c.id
  order by c.channel, c.score desc, j.id
$$;

revoke all on function public.invalidate_job_search_embedding(),
  public.job_search_vector(text,text[],text),
  public.search_job_candidates(text,text,jsonb,integer,vector,text,text)
  from public, anon, authenticated;
grant execute on function public.job_search_vector(text,text[],text),
  public.search_job_candidates(text,text,jsonb,integer,vector,text,text) to service_role;
notify pgrst, 'reload schema';
commit;
