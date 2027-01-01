import { getVersion } from "@/lib/data";

export async function GET(_: Request, { params }: RouteContext<"/g/[id]/version">) {
  return new Response(await getVersion((await params).id), { headers: { "cache-control": "no-store" } });
}
