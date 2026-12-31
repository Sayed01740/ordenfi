/** Only Analytics reads from the server before it can show. A loading file higher up would hide the text of every page at first. */
export default function Loading() {
  return (
    <div role="status" className="mx-auto w-full max-w-7xl animate-pulse space-y-6 p-6 motion-reduce:animate-none">
      <span className="sr-only">Loading analytics</span>
      <div className="mx-auto h-14 w-64 rounded-2xl bg-muted" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="h-[460px] rounded-2xl border border-border bg-card/60 lg:col-span-5" />
        <div className="h-[460px] rounded-2xl border border-border bg-card/60 lg:col-span-7" />
      </div>
    </div>
  );
}
