import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 px-4">
      <h1>We could not find that page</h1>
      <p className="text-soft">The link may be wrong, or you may not be in this group.</p>
      <Link href="/groups" className="btn">Go to your groups</Link>
    </main>
  );
}
