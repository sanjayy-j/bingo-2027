import { type NextRequest, NextResponse } from "next/server";
import { addressOf } from "@/lib/address";
import { checkState, getGoogleTokens, GOOGLE_CALLBACK, GOOGLE_COOKIE, googleClient } from "@/lib/google";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

async function signIn(request: NextRequest): Promise<boolean> {
  const { host, origin } = addressOf(request.headers);
  const client = googleClient(host);
  const code = request.nextUrl.searchParams.get("code");
  const nonce = checkState(request.cookies.get(GOOGLE_COOKIE)?.value, request.nextUrl.searchParams.get("state"));
  // No code means the player pressed Cancel.
  if (!client || !code || !nonce) return false;
  try {
    const { idToken, accessToken } = await getGoogleTokens(client, code, `${origin}${GOOGLE_CALLBACK}`);
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, access_token: accessToken, nonce });
    if (error) throw error;
    return true;
  } catch (error) {
    console.error("Google sign-in", error instanceof Error ? error.message : error);
    return false;
  }
}

/** Google sends players back here. */
export async function GET(request: NextRequest) {
  const path = (await signIn(request)) ? safePath(request.cookies.get("after-sign-in")?.value) : "/?problem=sign-in";
  // A relative address keeps the visitor on whichever address they came from.
  const response = new NextResponse(null, { status: 303, headers: { Location: path } });
  response.cookies.delete("after-sign-in");
  response.cookies.delete({ name: GOOGLE_COOKIE, path: GOOGLE_CALLBACK });
  return response;
}
