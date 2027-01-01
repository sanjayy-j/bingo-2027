/** Grey blocks in the shape of a page, so the header stays in place while it loads. */
export function PageSkeleton() {
  return (
    <div role="status" className="mx-auto w-full max-w-2xl px-3 sm:px-6 lg:max-w-5xl">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="skeleton grid gap-5">
        <div className="flex min-h-14 items-center lg:min-h-28"><div className="h-5 w-32 bg-rule" /></div>
        <div className="h-10 w-60 max-w-full bg-rule" />
        <div className="h-48 bg-ticket" />
        <div className="h-32 bg-ticket" />
      </div>
    </div>
  );
}
