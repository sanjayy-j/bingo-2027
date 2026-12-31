import { type NextRequest, NextResponse } from "next/server";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safePath(request.cookies.get("after-sign-in")?.value);
  let path = "/?problem=sign-in";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) path = next;
  }
  // A relative address keeps the visitor on whichever address they came from.
  const response = new NextResponse(null, { status: 303, headers: { Location: path } });
  response.cookies.delete("after-sign-in");
  return response;
}
