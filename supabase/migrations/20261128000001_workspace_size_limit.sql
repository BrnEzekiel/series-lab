-- Existing oversized rows remain readable; all new or updated rows must fit.
alter table public.workspaces
  add constraint workspaces_data_size_limit
  check (octet_length(data::text) <= 1048576) not valid;