-- Add temporary voter blocking flag to eligible_voters
alter table eligible_voters
  add column if not exists is_blocked boolean not null default false;
