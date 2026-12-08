-- Run in a disposable Phase 3 database. All fixtures roll back.
begin;
set local search_path = pg_catalog, extensions, public;
do $$
declare
  v vector := (array[1::real] || array_fill(0::real,array[767]))::vector;
  strict_filters jsonb := '{"workMode":"remote","country":"CA","location":"Toronto","minSalary":90000,"currency":"CAD","graduationYear":2027,"experienceYears":2,"requiredSkills":["PhaseProbe","React"],"excludedSkills":["Java"],"requireKnownExpiry":true}';
  f jsonb;
  ids text[];
  cases record;
begin
  insert into public.jobs(source,source_job_id,title,company,description,required_skills,location,
    work_mode,remote_countries,salary_min,salary_currency,posted_at,expires_at,
    graduation_year_min,graduation_year_max,min_experience_years,max_experience_years,
    embedding,embedding_model,embedding_config,embedding_content_hash,embedding_generated_at,embedding_current)
  select 'phase3-sql-test',tag,'PhaseProbe Engineer','Synthetic','PhaseProbe PhaseProbe',array['PhaseProbe','React'],
    'Toronto, CA','remote',array['CA'],100000,'CAD',now()-interval '3 days',now()+interval '5 days',
    2026,2027,1,2,v,'test','test',repeat('a',64),now(),true
  from unnest(array['eligible','expired','unknown','wrong','stale']) tag;
  update public.jobs set expires_at=now()-interval '1 day' where source='phase3-sql-test' and source_job_id='expired';
  update public.jobs set salary_min=null,min_experience_years=null,max_experience_years=null,
    graduation_year_min=null,graduation_year_max=null,remote_countries='{}',expires_at=null
    where source='phase3-sql-test' and source_job_id='unknown';
  update public.jobs set salary_currency='USD',remote_countries=array['US'],work_mode='hybrid',location='Seattle, US',
    required_skills=array['PhaseProbe','Java'],graduation_year_max=2026,max_experience_years=1
    where source='phase3-sql-test' and source_job_id='wrong';
  update public.jobs set description='PhaseProbe edited' where source='phase3-sql-test' and source_job_id='stale';
  if (select embedding_current from public.jobs where source='phase3-sql-test' and source_job_id='stale') then
    raise exception 'source edit failed to invalidate vector'; end if;

  -- Eligible and stale documents can both match text. Only the eligible vector qualifies.
  select array_agg(method order by method) into ids from public.search_job_candidates('PhaseProbe','hybrid',strict_filters,1,v,'test','test');
  if ids is distinct from array['keyword','semantic'] then raise exception 'filter/pool failed %',ids; end if;
  if (select job->>'id' from public.search_job_candidates('PhaseProbe','semantic',strict_filters,1,v,'test','test'))
    is distinct from (select id::text from public.jobs where source='phase3-sql-test' and source_job_id='eligible') then
    raise exception 'ineligible or stale vector'; end if;

  for cases in select * from (values
    ('{"minSalary":90000,"currency":"CAD"}','unknown'), ('{"minSalary":90000,"currency":"CAD"}','wrong'),
    ('{"graduationYear":2027}','unknown'), ('{"graduationYear":2027}','wrong'),
    ('{"experienceYears":2}','unknown'), ('{"experienceYears":2}','wrong'),
    ('{"country":"CA"}','unknown'), ('{"country":"CA"}','wrong'), ('{"workMode":"remote"}','wrong'),
    ('{"location":"Toronto"}','wrong'), ('{"requiredSkills":["React"]}','wrong'),
    ('{"excludedSkills":["Java"]}','wrong'), ('{"requireKnownExpiry":true}','unknown'), ('{}','expired')
  ) t(filters, excluded) loop
    f := cases.filters::jsonb;
    if exists (select 1 from public.search_job_candidates('PhaseProbe','keyword',f,100,null,'test','test') c
      join public.jobs j on j.id=(c.job->>'id')::uuid where j.source='phase3-sql-test' and j.source_job_id=cases.excluded) then
      raise exception 'filter failed % %',f,cases.excluded; end if;
  end loop;
  if exists(select 1 from public.search_job_candidates('!!!','keyword','{}',20,null,'test','test')) then
    raise exception 'unexpected punctuation match'; end if;
  if exists(select 1 from public.search_job_candidates('PhaseProbe','semantic',strict_filters,50,v,'other-model','test'))
    or exists(select 1 from public.search_job_candidates('PhaseProbe','semantic',strict_filters,50,v,'test','old-config')) then
    raise exception 'incompatible semantic configuration'; end if;

  -- Force the expired listing to win BOTH raw rankings if LIMIT is applied too early.
  update public.jobs set required_skills=array['CutoffFixture'],title='CutoffFixture',
    description='CutoffFixture' where source='phase3-sql-test' and source_job_id='expired';
  update public.jobs set required_skills=array['CutoffFixture'],title='Analyst',
    description='CutoffFixture' where source='phase3-sql-test' and source_job_id='eligible';
  update public.jobs set embedding_current=true where source='phase3-sql-test' and source_job_id='expired';
  update public.jobs set embedding=(array[0::real,1::real] || array_fill(0::real,array[766]))::vector,
    embedding_current=true where source='phase3-sql-test' and source_job_id='eligible';
  select array_agg(method order by method) into ids from public.search_job_candidates(
    'CutoffFixture','hybrid','{"requiredSkills":["CutoffFixture"]}',1,v,'test','test');
  if ids is distinct from array['keyword','semantic'] then raise exception 'limit preceded eligibility'; end if;
  update public.jobs set required_skills='{}' where source='phase3-sql-test' and source_job_id='eligible';
  if exists(select 1 from public.search_job_candidates('CutoffFixture','keyword','{"excludedSkills":["Java"]}',100,null,'','')) then
    raise exception 'unknown skills satisfied strict exclusion'; end if;
  if has_function_privilege('anon','public.search_job_candidates(text,text,jsonb,integer,vector,text,text)','execute')
    or has_function_privilege('authenticated','public.search_job_candidates(text,text,jsonb,integer,vector,text,text)','execute') then
    raise exception 'retrieval function publicly callable'; end if;
end;
$$;
rollback;
