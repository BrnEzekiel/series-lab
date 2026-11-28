create table public.workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;
revoke all on public.workspaces from anon, authenticated;
grant select on public.workspaces to authenticated;
create policy "owners can read their workspace" on public.workspaces
  for select to authenticated using ((select auth.uid()) = owner_id);

create function public.save_workspace(p_data jsonb, p_expected_revision integer)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_revision integer;
begin
  if v_owner is null then raise exception 'authentication required'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'invalid workspace or revision';
  end if;
  if p_expected_revision = 0 then
    insert into public.workspaces(owner_id, data, revision)
      values (v_owner, p_data, 1) on conflict (owner_id) do nothing
      returning revision into v_revision;
  else
    update public.workspaces set data = p_data, revision = revision + 1, updated_at = now()
      where owner_id = v_owner and revision = p_expected_revision
      returning revision into v_revision;
  end if;
  return v_revision;
end;
$$;
revoke all on function public.save_workspace(jsonb, integer) from public, anon;
grant execute on function public.save_workspace(jsonb, integer) to authenticated;