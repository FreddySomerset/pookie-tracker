-- Pookie Tracker initial schema
--
-- Day-counting rule: ANY-PRESENCE. Any sample on a date in a state counts as
-- one day in that state. "Date" is the local date at the location's timezone
-- (filled in from lat/lng by the ingest endpoint via the geo-tz package).

create extension if not exists postgis;
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- People being tracked
-- ----------------------------------------------------------------------------
create table tracked_users (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,

  -- Owntracks publishes location updates over HTTP basic auth.
  -- Username is the Owntracks "device id" / username configured on the phone.
  owntracks_username text not null unique,

  -- Hash of the basic-auth password (verified in the ingest endpoint).
  -- Stored as bcrypt or argon2 — never plaintext.
  basic_auth_hash text not null,

  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Raw location samples streamed from Owntracks
-- ----------------------------------------------------------------------------
create table location_samples (
  id bigserial primary key,
  user_id uuid not null references tracked_users(id) on delete cascade,

  -- Time of the location fix on the phone (Owntracks `tst`, unix seconds).
  recorded_at timestamptz not null,

  lat double precision not null,
  lng double precision not null,

  -- PostGIS point for spatial queries (proximity, boundary lookups, etc.)
  geom geography(Point, 4326) generated always as (
    st_setsrid(st_makepoint(lng, lat), 4326)::geography
  ) stored,

  accuracy_m   double precision,  -- Owntracks `acc`
  altitude_m   double precision,  -- Owntracks `alt`
  velocity_kmh double precision,  -- Owntracks `vel`
  battery_pct  int,               -- Owntracks `batt`

  -- Reverse-geocoded by the ingest endpoint at write time.
  -- All nullable because lookups can fail at coastlines / over open water.
  state   text,  -- e.g. 'California', 'South Carolina'; null if outside US
  country text,  -- e.g. 'United States'
  tz      text,  -- IANA tz, e.g. 'America/Los_Angeles'

  -- Full Owntracks payload for debugging / future reprocessing.
  raw jsonb not null,

  created_at timestamptz not null default now()
);

create index location_samples_user_time_idx on location_samples (user_id, recorded_at desc);
create index location_samples_geom_idx      on location_samples using gist (geom);
create index location_samples_state_idx     on location_samples (state) where state is not null;

-- ----------------------------------------------------------------------------
-- Day-presence: any-presence rule.
-- One row per (user, local-date, state, country). A sample with no resolved
-- state still produces a row (state = null) so we can see "outside US" days.
-- ----------------------------------------------------------------------------
create view daily_presence as
select distinct
  user_id,
  (recorded_at at time zone coalesce(tz, 'UTC'))::date as local_date,
  state,
  country
from location_samples;

-- Day counts per (user, state) over a date range.
-- Use this from the dashboard.
create or replace function day_counts_by_state(
  p_user_id uuid,
  p_start   date,
  p_end     date
)
returns table (state text, country text, day_count bigint)
language sql stable as $$
  select state, country, count(*)::bigint as day_count
  from daily_presence
  where user_id = p_user_id
    and local_date between p_start and p_end
  group by state, country
  order by day_count desc;
$$;

-- ----------------------------------------------------------------------------
-- Row-level security
-- ----------------------------------------------------------------------------
-- We deny all anon/auth access. The ingest endpoint and dashboard run on the
-- server with the service_role key, which bypasses RLS. The anon key (which
-- could leak to the browser) cannot read or write tracking data.
alter table tracked_users    enable row level security;
alter table location_samples enable row level security;
