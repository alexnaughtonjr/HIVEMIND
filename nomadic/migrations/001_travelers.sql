create table if not exists travelers (
  id text primary key,
  token_hash text not null unique,
  name text not null,
  age text not null,
  home text not null,
  dog boolean not null default false,
  rescue boolean not null default false,
  town text not null default '',
  state_name text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists connection_requests (
  id text primary key,
  from_id text not null references travelers(id),
  to_id text not null references travelers(id),
  status text not null,
  created_at timestamptz not null default now(),
  unique (from_id, to_id)
);

create table if not exists messages (
  id text primary key,
  from_id text not null references travelers(id),
  to_id text not null references travelers(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists blocks (
  blocker_id text not null references travelers(id),
  blocked_id text not null references travelers(id),
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create index if not exists travelers_town_updated on travelers (town, updated_at);
create index if not exists messages_pair on messages (from_id, to_id, created_at);
