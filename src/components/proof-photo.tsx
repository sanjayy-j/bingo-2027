/** A private photo. The address sends players who may see it to a signed link. */
export function ProofPhoto({ path, goal }: { path: string; goal: string | null }) {
  return (
    <a href={`/proof/${path}`} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- a signed link cannot be cached or resized */}
      <img src={`/proof/${path}`} alt={`Proof photo${goal ? ` for “${goal}”` : ""}`} loading="lazy" className="max-h-96 w-full rounded-lg bg-page object-contain" />
    </a>
  );
}
