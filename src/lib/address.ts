/** The address this request came to, also behind Vercel's proxy. */
export function addressOf(headers: Headers): { host: string | null; origin: string } {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  return { host, origin: `${headers.get("x-forwarded-proto") ?? "http"}://${host}` };
}
