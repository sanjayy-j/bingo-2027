import { signProof } from "@/lib/proof";

/** Sends a player who may see a photo to a short-lived signed link. */
export async function GET(_: Request, { params }: RouteContext<"/proof/[...path]">) {
  const link = await signProof((await params).path.join("/"));
  if (!link) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 302, headers: { location: link, "cache-control": "private, max-age=50" } });
}
