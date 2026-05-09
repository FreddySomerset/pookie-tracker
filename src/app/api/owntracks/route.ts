import bcrypt from "bcryptjs";
import { geocode } from "@/lib/geocode";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Owntracks publishes many `_type` values (location, lwt, status, transition,
// waypoint, beacon, etc.). We only persist `location`. For everything else we
// return an empty array so Owntracks treats the post as successful.
//
// HTTP basic auth: Owntracks sends `Authorization: Basic <base64(user:pass)>`
// configured per-phone. We map username → tracked_users row and verify the
// password against its bcrypt hash.

type OwntracksLocationPayload = {
  _type: "location";
  lat: number;
  lon: number;
  tst: number; // unix epoch seconds
  acc?: number; // accuracy, meters
  alt?: number; // altitude, meters
  vel?: number; // velocity, km/h
  batt?: number; // battery %, 0–100
};

function parseBasicAuth(
  header: string | null,
): { user: string; pass: string } | null {
  if (!header || !header.startsWith("Basic ")) return null;
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf-8");
    const sep = decoded.indexOf(":");
    if (sep < 0) return null;
    return { user: decoded.slice(0, sep), pass: decoded.slice(sep + 1) };
  } catch {
    return null;
  }
}

function unauthorized(): Response {
  return new Response("unauthorized", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="owntracks"' },
  });
}

export async function POST(request: Request): Promise<Response> {
  const creds = parseBasicAuth(request.headers.get("authorization"));
  if (!creds) return unauthorized();

  const sb = supabaseAdmin();
  const { data: user, error: userErr } = await sb
    .from("tracked_users")
    .select("id, basic_auth_hash")
    .eq("owntracks_username", creds.user)
    .maybeSingle();
  if (userErr || !user) return unauthorized();

  const passwordOk = await bcrypt.compare(creds.pass, user.basic_auth_hash);
  if (!passwordOk) return unauthorized();

  // Owntracks expects a JSON array; an empty array means "no friend updates".
  const ack = Response.json([]);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ack;
  }

  const payload = body as Partial<OwntracksLocationPayload> & {
    _type?: string;
  };
  if (payload._type !== "location") return ack;

  const lat = Number(payload.lat);
  const lng = Number(payload.lon);
  const tst = Number(payload.tst);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(tst)) {
    return ack;
  }

  const { state, country, tz } = geocode(lat, lng);

  const { error: insertErr } = await sb.from("location_samples").insert({
    user_id: user.id,
    recorded_at: new Date(tst * 1000).toISOString(),
    lat,
    lng,
    accuracy_m: payload.acc ?? null,
    altitude_m: payload.alt ?? null,
    velocity_kmh: payload.vel ?? null,
    battery_pct: payload.batt ?? null,
    state,
    country,
    tz,
    raw: body as object,
  });

  if (insertErr) {
    console.error("location_samples insert failed", insertErr);
    return new Response("insert failed", { status: 500 });
  }

  return ack;
}
