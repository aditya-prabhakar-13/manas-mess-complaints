// Shown instantly while a server-rendered page loads after a <Link> tap, so the
// screen responds at once instead of looking frozen. Server component, no JS.
export default function Loading() {
  return (
    <main id="main" className="page" aria-busy="true">
      <div className="wrap wrap-m">
        <div className="empty" role="status">
          Loading…
        </div>
      </div>
    </main>
  );
}
