/** The shape of a card, so the page does not jump when it arrives. */
export default function LoadingCard() {
  return (
    <div role="status" className="mx-auto w-full max-w-2xl px-3 sm:px-6">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="skeleton grid gap-4">
        <div className="flex min-h-14 items-center lg:min-h-28"><div className="h-5 w-32 bg-rule" /></div>
        <div className="h-20 w-52 bg-rule" />
        <div className="board">{Array.from({ length: 25 }, (_, i) => <div key={i} className="square" />)}</div>
      </div>
    </div>
  );
}
