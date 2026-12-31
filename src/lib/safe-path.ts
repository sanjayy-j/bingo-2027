/** Allows only paths inside this site, so a link cannot send players elsewhere. */
export function safePath(value: string | null | undefined, fallback = "/groups"): string {
  return value && /^\/(?![/\\])[\w\-/]*$/.test(value) ? value : fallback;
}
