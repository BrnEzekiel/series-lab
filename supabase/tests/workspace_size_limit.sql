-- Run as a privileged operator after both migrations, against a disposable database.
begin;
do $$
declare
  owner uuid := '00000000-0000-0000-0000-000000000001';
  at_limit jsonb := jsonb_build_object('x', repeat('a', 1048567));
  over_limit jsonb := jsonb_build_object('x', repeat('a', 1048568));
begin
  if octet_length(at_limit::text) <> 1048576 or octet_length(over_limit::text) <> 1048577 then
    raise exception 'test data has unexpected JSONB text length';
  end if;
  insert into auth.users(id) values (owner);
  insert into public.workspaces(owner_id, data, revision) values (owner, at_limit, 1);
  begin
    update public.workspaces set data = over_limit where owner_id = owner;
    raise exception 'oversized update was accepted';
  exception when check_violation then null;
  end;
  delete from public.workspaces where owner_id = owner;
  begin
    insert into public.workspaces(owner_id, data, revision) values (owner, over_limit, 1);
    raise exception 'oversized insert was accepted';
  exception when check_violation then null;
  end;
  if octet_length(jsonb_build_object('x', 'é')::text) <= char_length(jsonb_build_object('x', 'é')::text) then
    raise exception 'test requires a UTF-8 database';
  end if;
end $$;
rollback;