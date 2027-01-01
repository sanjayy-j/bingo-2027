import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "./supabase/server";

const MAX_BYTES = 4 * 1024 * 1024;
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;

const photos = async () => (await createClient()).storage.from("proofs");

/** Stores the photo from a form. The path is null if no photo was chosen. */
export async function uploadProof(group: string, goal: string, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { path: null, error: null };
  const bytes = new Uint8Array(await file.arrayBuffer());
  // The page turns every photo into a JPEG, so anything else did not come from it.
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg || bytes.length > MAX_BYTES)
    return { path: null, error: "That photo could not be used. Choose another one." };
  const path = `${group}/${goal}/${randomUUID()}.jpg`;
  const { error } = await (await photos()).upload(path, bytes, { contentType: "image/jpeg" });
  if (error) console.error("upload proof", error);
  return error ? { path: null, error: "The photo did not upload. Try again." } : { path, error: null };
}

/** Deletes photos of a goal that it no longer uses. The database keeps the current one. */
export async function removeUnusedProof(group: string, goal: string) {
  const store = await photos();
  const { data } = await store.list(`${group}/${goal}`);
  if (data?.length) await store.remove(data.map((file) => `${group}/${goal}/${file.name}`));
}

/** A link that opens one photo for a minute, or null if this player may not see it. */
export async function signProof(path: string): Promise<string | null> {
  if (!PATH.test(path)) return null;
  const { data } = await (await photos()).createSignedUrl(path, 60);
  return data?.signedUrl ?? null;
}
