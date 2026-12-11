"use client";

export default function OfflinePage() {
  return (
    <main id="main" className="page">
      <div className="wrap wrap-s">
        <section className="card stack" aria-labelledby="offline-title">
          <h1 id="offline-title">You are offline</h1>
          <p className="muted">
            The complaint portal requires an internet connection to submit complaints and verify
            your identity. Please reconnect and try again.
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Retry connection
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
