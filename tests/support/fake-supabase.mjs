// A small local stand-in for Supabase, for the demo and browser tests only.
// It runs the real migrations, but sign-in is just a choice of invented players.
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createDatabase } from "./database.mjs";

const PLAYERS = [
  ["00000000-0000-4000-8000-000000000001", "Asha"],
  ["00000000-0000-4000-8000-000000000002", "Ben"],
  ["00000000-0000-4000-8000-000000000003", "Chen"],
];

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function startFakeSupabase(port) {
  const secret = randomUUID();
  const codes = new Map();
  const db = await createDatabase();
  for (const [id, name] of PLAYERS) await db.addUser(id, name);
  // Keeps the demo playable whatever today's date is.
  await db.raw.exec(`
    alter table public.groups alter column lock_deadline set default now() + interval '7 days';
    alter table public.groups alter column ends_at set default now() + interval '300 days';`);

  const sign = (body) => createHmac("sha256", secret).update(body).digest("base64url");
  const userOf = (id) => ({ id, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date(0).toISOString() });

  function session(id) {
    const exp = Math.floor(Date.now() / 1000) + 86_400;
    const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, aud: "authenticated", role: "authenticated", exp })}`;
    return { access_token: `${body}.${sign(body)}`, token_type: "bearer", expires_in: 86_400, expires_at: exp, refresh_token: id, user: userOf(id) };
  }

  function playerFrom(request) {
    const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
    const [head, body, signature] = token.split(".");
    if (!signature || sign(`${head}.${body}`) !== signature) return null;
    return JSON.parse(Buffer.from(body, "base64url")).sub;
  }

  // Photos stay in memory. The real policies decide who can add, see and delete them.
  const photos = new Map();
  const links = new Map();
  async function storage(request, response, json, path, body, raw) {
    const player = playerFrom(request);
    const see = async (name) =>
      (await db.as(player, "select name from storage.objects where name = $1", [name])).length > 0;

    if (request.method === "GET" && path.startsWith("sign/proofs/")) {
      const photo = photos.get(links.get(new URL(request.url, "http://localhost").searchParams.get("token")));
      if (!photo) return json(400, { message: "Link expired" });
      response.writeHead(200, { "content-type": "image/jpeg" });
      return response.end(photo);
    }
    if (path.startsWith("sign/proofs/")) {
      const name = path.slice(12);
      if (!(await see(name))) return json(400, { statusCode: "404", message: "Object not found" });
      const token = randomUUID();
      links.set(token, name);
      return json(200, { signedURL: `/object/sign/proofs/${name}?token=${token}` });
    }
    if (path === "list/proofs") {
      const rows = await db.as(player, "select name from storage.objects where name like $1", [`${body.prefix}/%`]);
      return json(200, rows.map((row) => ({ name: row.name.split("/").pop() })));
    }
    if (request.method === "DELETE") {
      const rows = await db.as(player, "delete from storage.objects where name = any ($1) returning name", [body.prefixes]);
      for (const { name } of rows) photos.delete(name);
      return json(200, rows);
    }
    const name = path.replace(/^proofs\//, "");
    await db.as(player, "insert into storage.objects (bucket_id, name) values ('proofs', $1)", [name]);
    photos.set(name, raw);
    return json(200, { Key: path, Id: randomUUID() });
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://localhost:${port}`);
    const json = (status, value) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value ?? null));
    };
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const isJson = request.headers["content-type"]?.startsWith("application/json");
    const body = isJson && raw.length ? JSON.parse(raw.toString()) : {};

    // Ends every demo game, to try the results page.
    if (url.pathname === "/demo/end-games" && request.method === "POST") {
      await db.raw.exec("update public.groups set lock_deadline = now() - interval '1 minute', ends_at = now() - interval '1 second'");
      return json(200, { ended: true });
    }
    if (url.pathname === "/auth/v1/authorize") {
      const back = new URL(url.searchParams.get("redirect_to"));
      if (!["localhost", "127.0.0.1"].includes(back.hostname)) return json(400, { message: "Local addresses only" });
      const links = PLAYERS.map(([id, name]) => {
        const code = randomUUID();
        codes.set(code, id);
        return `<p><a href="${back.origin}/auth/callback?code=${code}">Play as ${name}</a></p>`;
      });
      response.writeHead(200, { "content-type": "text/html" });
      return response.end(`<!doctype html><title>Demo sign-in</title><h1>Demo sign-in</h1>${links.join("")}`);
    }
    // A stand-in for Google that is as strict as the real one about addresses and secrets.
    if (url.pathname === "/google/auth") {
      const q = Object.fromEntries(url.searchParams);
      const back = new URL(q.redirect_uri);
      if (back.hostname !== "localhost" || back.pathname !== "/auth/google" || q.client_id !== "demo-client" || q.response_type !== "code")
        return json(400, { error: "redirect_uri_mismatch" });
      const link = (values) => `${back}?${new URLSearchParams({ ...values, state: q.state })}`.replaceAll("&", "&amp;");
      const links = PLAYERS.map(([id, name]) => {
        const code = randomUUID();
        codes.set(code, { id, nonce: q.nonce, redirect: q.redirect_uri });
        return `<p><a href="${link({ code })}">Play as ${name}</a></p>`;
      });
      response.writeHead(200, { "content-type": "text/html" });
      return response.end(`<!doctype html><title>Demo sign-in</title><h1>Demo sign-in</h1>${links.join("")}<p><a href="${link({ error: "access_denied" })}">Cancel</a></p>`);
    }
    if (url.pathname === "/google/token") {
      const q = new URLSearchParams(raw.toString());
      const saved = codes.get(q.get("code"));
      codes.delete(q.get("code"));
      if (q.get("client_secret") !== "demo-secret") return json(401, { error: "invalid_client" });
      if (!saved?.redirect || saved.redirect !== q.get("redirect_uri")) return json(400, { error: "invalid_grant" });
      return json(200, { access_token: "demo-access", id_token: `demo.${encode({ sub: saved.id, nonce: saved.nonce })}.${sign(saved.id)}` });
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "id_token") {
      const [, token, signature] = (body.id_token ?? "").split(".");
      const claims = token ? JSON.parse(Buffer.from(token, "base64url")) : {};
      // Supabase wants the original nonce, and the access token that came with the other one.
      const valid = signature === sign(String(claims.sub)) && body.access_token === "demo-access"
        && createHash("sha256").update(body.nonce ?? "").digest("hex") === claims.nonce;
      return valid ? json(200, session(claims.sub)) : json(400, { error_code: "bad_jwt", msg: "Bad ID token" });
    }
    if (url.pathname === "/auth/v1/token") {
      const id = url.searchParams.get("grant_type") === "pkce" ? codes.get(body.auth_code) : body.refresh_token;
      codes.delete(body.auth_code);
      return id ? json(200, session(id)) : json(400, { error_code: "bad_code", msg: "Unknown code" });
    }
    if (url.pathname === "/auth/v1/user") {
      const id = playerFrom(request);
      return id ? json(200, userOf(id)) : json(401, { error_code: "bad_jwt", msg: "Sign in again" });
    }
    if (url.pathname === "/auth/v1/logout") return response.writeHead(204).end();

    if (url.pathname.startsWith("/storage/v1/object/")) {
      try {
        return await storage(request, response, json, url.pathname.slice(19), body, raw);
      } catch (error) {
        return json(400, { statusCode: "403", error: "Unauthorized", message: error.message });
      }
    }

    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (!rpc) return json(404, { message: "Not part of the demo" });
    try {
      const args = Object.fromEntries(
        Object.entries(body).map(([k, v]) => [k, v && typeof v === "object" ? JSON.stringify(v) : v]),
      );
      return json(200, await db.call(playerFrom(request), rpc[1], args));
    } catch (error) {
      return json(400, { code: error.code, message: error.message });
    }
  });
  await new Promise((resolve) => server.listen(port, resolve));
  return server;
}
