// Create a tracked_users row for one phone.
//
// Usage:
//   node --env-file=.env.local scripts/seed-user.mjs \
//     "<display_name>" "<owntracks_username>" "<password>"
//
// Run once per phone. The username + password get configured in the Owntracks
// app on that phone (User and Password fields, HTTP mode).

import bcrypt from "bcryptjs";
import { createClient } from "@supabase/supabase-js";

const [, , displayName, owntracksUsername, password] = process.argv;

if (!displayName || !owntracksUsername || !password) {
  console.error(
    'Usage: node --env-file=.env.local scripts/seed-user.mjs "<display_name>" "<owntracks_username>" "<password>"',
  );
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (did you pass --env-file=.env.local?)",
  );
  process.exit(1);
}

const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const hash = await bcrypt.hash(password, 12);

const { data, error } = await sb
  .from("tracked_users")
  .insert({
    display_name: displayName,
    owntracks_username: owntracksUsername,
    basic_auth_hash: hash,
  })
  .select("id, display_name, owntracks_username")
  .single();

if (error) {
  console.error("Insert failed:", error.message);
  process.exit(1);
}

console.log("Created tracked user:");
console.log(JSON.stringify(data, null, 2));
console.log("\nOwntracks credentials for this phone:");
console.log(`  username: ${owntracksUsername}`);
console.log(`  password: ${password}`);
