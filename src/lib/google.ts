import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Google sign-in that returns straight to this site, so Google shows this site's
 * address instead of the database's. Supabase still checks the token and keeps the
 * accounts, so players stay the same either way.
 */
export const GOOGLE_COOKIE = "google-sign-in";
export const GOOGLE_CALLBACK = "/auth/google";

type Client = { id: string; secret: string };

/** Nothing until it is set up, and on preview addresses, which Google does not know. */
export function googleClient(host: string | null): Client | null {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, VERCEL_PROJECT_PRODUCTION_URL: main } = process.env;
  return id && secret && (!main || host === main) ? { id, secret } : null;
}

// The demo has its own stand-in for Google. This is ignored on Vercel.
const standIn = () => (process.env.VERCEL ? undefined : process.env.DEMO_GOOGLE_URL);

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Two random values: one proves the answer belongs to this browser, the other ties the token to it. */
export function startGoogleSignIn(client: Client, redirectUri: string) {
  const state = randomBytes(32).toString("hex");
  const nonce = randomBytes(32).toString("hex");
  const url = new URL(standIn() ? `${standIn()}/auth` : "https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client.id, redirect_uri: redirectUri, response_type: "code", scope: "openid email profile",
    // Supabase compares this with the hash of the original.
    state, nonce: sha256(nonce),
  }).toString();
  return { url: url.toString(), cookie: `${state}.${nonce}` };
}

/** The saved nonce, if the answer's state is the one this browser was given. */
export function checkState(cookie: string | undefined, state: string | null): string | null {
  const [saved, nonce] = cookie?.split(".") ?? [];
  if (!saved || !nonce || !state || saved.length !== state.length) return null;
  return timingSafeEqual(Buffer.from(sha256(saved)), Buffer.from(sha256(state))) ? nonce : null;
}

/** Trades Google's one-time code for the player's tokens. */
export async function getGoogleTokens(client: Client, code: string, redirectUri: string) {
  const response = await fetch(standIn() ? `${standIn()}/token` : "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code, client_id: client.id, client_secret: client.secret, redirect_uri: redirectUri, grant_type: "authorization_code",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json();
  // Google's reason, such as "invalid_client". It holds nothing secret.
  if (!response.ok) throw new Error(`Google refused the sign-in: ${body.error}`);
  return { idToken: String(body.id_token), accessToken: String(body.access_token) };
}
