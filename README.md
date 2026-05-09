# Pookie Tracker

Personal location tracker for two people. Phones run [OwnTracks](https://owntracks.org/), which POSTs location updates to a Next.js endpoint, which writes them to Supabase. A dashboard shows a map and per-state day counts (any-presence rule, local-tz at the location).

## Stack

- **Next.js 16** (App Router) — ingest endpoint + dashboard
- **Supabase** (Postgres + PostGIS) — storage
- **OwnTracks** (iOS app, HTTP mode) — clients on each phone
- **geo-tz** + **turf** + boundary GeoJSON — offline reverse geocoding (lat/lng → state, country, IANA tz)

## Setup

### 1. Provision Supabase

1. Create a new Supabase project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Once provisioned, open the **SQL Editor** and run [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql).
3. Copy these values from **Project Settings → API**:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY`
4. Insert a row in `tracked_users` for each phone (one for you, one for your wife). The `basic_auth_hash` value is a bcrypt/argon2 hash of the password OwnTracks will send — generation script comes later.

### 2. Local env

```bash
cp .env.local.example .env.local
# then fill in the four variables
```

### 3. Run

```bash
npm run dev
```

App boots on [http://localhost:3000](http://localhost:3000).

### 4. OwnTracks (iOS, both phones)

To be configured after the ingest endpoint is wired up. You'll set Mode = HTTP, URL = your deployed ingest endpoint, and supply the basic-auth user/password matching `tracked_users`.

## Day-counting rule

Any-presence rule, evaluated in local time at the location:

> If user X has at least one location sample on date D (local time) in state S, that's one day in S.

This matches the conservative interpretation auditors use for state residency tests (e.g. NY's 183-day rule). A single calendar day can produce a day in multiple states if you cross a border — that's intentional.
