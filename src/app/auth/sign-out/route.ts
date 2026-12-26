import { redirectTo } from "@/lib/supabase/redirect";
import { createClient } from "@/lib/supabase/server";

/** POST only, so a link or image cannot sign someone out. Ends this device's session, not the others. */
export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  return redirectTo("/sign-in");
}
