import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkState, getGoogleTokens, googleClient, startGoogleSignIn } from "@/lib/google";

const client = { id: "client", secret: "secret" };
const back = "https://bingo.example/auth/google";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("signing in with Google directly", () => {
  it("is used only once it is set up, and only on the main address", () => {
    expect(googleClient("bingo.example")).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_ID", "client");
    expect(googleClient("bingo.example")).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "bingo.example");
    expect(googleClient("bingo.example")).toEqual(client);
    expect(googleClient("preview.example")).toBeNull();
    expect(googleClient(null)).toBeNull();
  });

  it("sends players to Google with new random values each time, and never the secret", () => {
    const { url, cookie } = startGoogleSignIn(client, back);
    const { origin, searchParams } = new URL(url);
    const [state, nonce] = cookie.split(".");
    expect(origin).toBe("https://accounts.google.com");
    expect(Object.fromEntries(searchParams)).toEqual({
      client_id: "client", redirect_uri: back, response_type: "code", scope: "openid email profile",
      state, nonce: createHash("sha256").update(nonce).digest("hex"),
    });
    expect(url).not.toContain("secret");
    expect(startGoogleSignIn(client, back).cookie).not.toBe(cookie);
  });

  it("accepts an answer only in the browser that asked", () => {
    const { cookie } = startGoogleSignIn(client, back);
    const [state, nonce] = cookie.split(".");
    expect(checkState(cookie, state)).toBe(nonce);
    for (const [saved, given] of [[cookie, "0".repeat(64)], [cookie, null], [cookie, ""], [undefined, state], ["", ""], [".", ""], [state, state]] as const)
      expect(checkState(saved, given)).toBeNull();
  });

  it("ignores the demo's stand-in on Vercel", () => {
    vi.stubEnv("DEMO_GOOGLE_URL", "http://localhost:1/google");
    expect(startGoogleSignIn(client, back).url).toContain("http://localhost:1/google/auth");
    vi.stubEnv("VERCEL", "1");
    expect(startGoogleSignIn(client, back).url).toContain("https://accounts.google.com/");
  });

  it("trades the code for tokens, and explains a refusal", async () => {
    const fetch = vi.fn(async () => Response.json({ id_token: "id", access_token: "access" }));
    vi.stubGlobal("fetch", fetch);
    expect(await getGoogleTokens(client, "code", back)).toEqual({ idToken: "id", accessToken: "access" });
    vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_client" }, { status: 401 }));
    await expect(getGoogleTokens(client, "code", back)).rejects.toThrow("invalid_client");
  });
});
