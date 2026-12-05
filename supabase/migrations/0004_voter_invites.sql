-- Track when voting links were emailed to each eligible voter
alter table eligible_voters
  add column if not exists last_invited_at timestamptz,
  add column if not exists invite_count integer not null default 0;
