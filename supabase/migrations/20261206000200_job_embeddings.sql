begin;

-- Phase 1 enables pgvector in extensions. Also resolve existing public installs.
set local search_path = pg_catalog, extensions, public;

alter table public.jobs
  add column embedding vector(768),
  add column embedding_model text,
  add column embedding_config text,
  add column embedding_content_hash text,
  add column embedding_generated_at timestamptz,
  add column embedding_revision bigint not null default 0,
  add constraint jobs_embedding_complete check (
    num_nonnulls(embedding, embedding_model, embedding_config,
                 embedding_content_hash, embedding_generated_at) in (0, 5)
    and (embedding is null or abs(vector_norm(embedding) - 1) < 0.0001)
    and embedding_content_hash ~ '^[0-9a-f]{64}$'
  );

-- A writer must still see the revision it read before calling the provider.
-- Bump on source edits and successful vector writes, including competing runs.
create function public.bump_job_embedding_revision() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.embedding_revision := old.embedding_revision + 1;
  return new;
end;
$$;
revoke all on function public.bump_job_embedding_revision() from public, anon, authenticated, service_role;

create trigger jobs_embedding_revision
before update of title, description, required_skills, company,
  embedding, embedding_model, embedding_config, embedding_content_hash, embedding_generated_at
on public.jobs for each row execute function public.bump_job_embedding_revision();

grant update (embedding, embedding_model, embedding_config, embedding_content_hash, embedding_generated_at)
on public.jobs to service_role;

notify pgrst, 'reload schema';
commit;
