begin;
set local search_path=pg_catalog,extensions,public;
set local role service_role;
do $$
declare
 t timestamptz:=now();
 row jsonb:='{"id":"101","title":"Indexfixture Engineer","company":"Fixture","description":"Maintain Indexfixture","url":"https://example.invalid/phase6","location":"Unspecified","skills":[],"hash":"a"}';
 result jsonb;
 jobid uuid;
 v vector:=(array[1::real]||array_fill(0::real,array[767]))::vector;
begin
 result:=public.sync_greenhouse('phase6test',t,1,array['101'],jsonb_build_array(row));
 if result->>'inserted'<>'1' then raise exception 'insert'; end if;
 select id into strict jobid from public.jobs where source='greenhouse:phase6test';
 result:=public.sync_greenhouse('phase6test',t+interval '1s',1,array['101'],jsonb_build_array(row));
 if result->>'unchanged'<>'1' then raise exception 'duplicate'; end if;
 if exists(select 1 from public.search_job_candidates('Indexfixture','keyword','{"dataset":"synthetic"}',10,null,'','')) then raise exception 'synthetic leak';end if;
 if not exists(select 1 from public.search_job_candidates('Indexfixture','keyword','{}',10,null,'','')) then raise exception 'missing real';end if;
 update public.jobs set embedding=v,embedding_model='test',embedding_config='test',embedding_content_hash=repeat('a',64),embedding_generated_at=now(),embedding_current=true where id=jobid;
 row:=row||'{"hash":"b","description":"Changed description"}';
 result:=public.sync_greenhouse('phase6test',t+interval '2s',1,array['101'],jsonb_build_array(row));
 if result->>'updated'<>'1' or (select embedding_current from public.jobs where id=jobid) then raise exception 'stale embedding'; end if;
 begin
 perform public.sync_greenhouse('phase6test',t+interval '3s',1,'{}','[]');
 raise exception 'accepted partial'; exception when raise_exception then if sqlerrm<>'Incomplete snapshot' then raise;end if;end;
 if not(select active from public.jobs where id=jobid) then raise exception 'partial closed listing';end if;
 result:=public.sync_greenhouse('phase6test',t+interval '4s',0,'{}','[]');
 if result->>'closed'<>'1' or exists(select 1 from public.search_job_candidates('Indexfixture','keyword','{}',10,null,'','')) then raise exception 'closure';end if;
 result:=public.sync_greenhouse('phase6test',t+interval '5s',1,array['101'],jsonb_build_array(row));
 if not(select active from public.jobs where id=jobid) then raise exception 'reopen';end if;
 row:=row||jsonb_build_object('expiry',now()-interval '1 day','hash','c');
 perform public.sync_greenhouse('phase6test',t+interval '6s',1,array['101'],jsonb_build_array(row));
 if exists(select 1 from public.search_job_candidates('Indexfixture','keyword','{}',10,null,'','')) then raise exception 'expired';end if;
end $$;
rollback;
