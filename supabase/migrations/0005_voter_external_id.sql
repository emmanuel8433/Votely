-- Add external identity (staff/student/member ID) and alias-normalized email columns to eligible_voters
alter table eligible_voters
  add column if not exists external_id text,
  add column if not exists normalized_email text;

-- Prevent the same staff/student/member ID from being enrolled twice in one election
create unique index if not exists eligible_voters_election_external_id_uidx
  on eligible_voters (election_id, lower(trim(external_id)))
  where external_id is not null and length(trim(external_id)) > 0;

-- Prevent Gmail/alias duplicates (e.g. jane.doe+1@gmail.com vs janedoe@gmail.com)
create unique index if not exists eligible_voters_election_normalized_email_uidx
  on eligible_voters (election_id, normalized_email)
  where normalized_email is not null and length(trim(normalized_email)) > 0;
