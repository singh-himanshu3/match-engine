begin;

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (btrim(source) <> ''),
  source_job_id text not null check (btrim(source_job_id) <> ''),
  canonical_url text unique check (btrim(canonical_url) <> ''),
  is_synthetic boolean not null default false,
  company text not null check (btrim(company) <> ''),
  title text not null check (btrim(title) <> ''),
  description text not null check (btrim(description) <> ''),
  required_skills text[] not null default '{}',
  location text not null check (btrim(location) <> ''),
  work_mode text not null check (work_mode in ('onsite', 'hybrid', 'remote')),
  -- ISO country codes for remote hiring. Empty means no stated country restriction.
  remote_countries text[] not null default '{}',
  salary_min integer check (salary_min >= 0),
  salary_max integer check (salary_max >= 0),
  salary_currency text check (salary_currency ~ '^[A-Z]{3}$'),
  min_experience_years numeric(4,1) check (min_experience_years >= 0),
  max_experience_years numeric(4,1) check (max_experience_years >= 0),
  graduation_year_min smallint check (graduation_year_min between 1900 and 2200),
  graduation_year_max smallint check (graduation_year_max between 1900 and 2200),
  posted_at timestamptz not null,
  expires_at timestamptz,
  unique (source, source_job_id),
  check (work_mode <> 'onsite' or cardinality(remote_countries) = 0),
  check ((salary_min is null and salary_max is null) or salary_currency is not null),
  check (salary_min <= salary_max),
  check (min_experience_years <= max_experience_years),
  check (graduation_year_min <= graduation_year_max),
  check (expires_at > posted_at)
);

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  skills text[] not null default '{}',
  experience_years numeric(4,1) check (experience_years >= 0),
  graduation_year smallint check (graduation_year between 1900 and 2200),
  country_code text check (country_code ~ '^[A-Z]{2}$'),
  preferred_roles text[] not null default '{}',
  preferred_locations text[] not null default '{}',
  preferred_work_modes text[] not null default '{}'
    check (preferred_work_modes <@ array['onsite', 'hybrid', 'remote']),
  target_salary_min integer check (target_salary_min >= 0),
  target_salary_currency text check (target_salary_currency ~ '^[A-Z]{3}$'),
  check (target_salary_min is null or target_salary_currency is not null)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  title text,
  created_at timestamptz not null default now()
);
create index conversations_user_created_idx on public.conversations (user_id, created_at);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  content text not null check (btrim(content) <> ''),
  created_at timestamptz not null default now()
);
create index messages_conversation_id_idx on public.messages (conversation_id, id);

create table public.job_feedback (
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  preference text not null check (preference in ('interested', 'not_interested')),
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
create index job_feedback_job_idx on public.job_feedback (job_id);

alter table public.jobs enable row level security;
alter table public.user_profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.job_feedback enable row level security;

-- Start with closed tables, including on projects with legacy default grants.
revoke all privileges on table public.jobs, public.user_profiles, public.conversations,
  public.messages, public.job_feedback from public, anon, authenticated, service_role;
revoke all privileges on sequence public.messages_id_seq from public, anon, authenticated, service_role;
-- The only application query this phase is the server-side jobs readiness probe.
grant select on public.jobs to service_role;

commit;
