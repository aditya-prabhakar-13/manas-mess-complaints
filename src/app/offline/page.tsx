"use client";

export default function OfflinePage() {
  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "560px" }}>
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">MESS COMPLAINT PORTAL</div>
        </div>

        <div className="card" style={{ textAlign: "center" }}>
          <div className="card-header">
            <span>NO CONNECTION</span>
          </div>

          <div style={{ fontSize: "4rem", margin: "16px 0 8px" }}>⚡</div>

          <p style={{ fontSize: "1.1rem", marginBottom: "8px" }}>
            <strong>YOU ARE OFFLINE</strong>
          </p>

          <p
            style={{
              fontSize: "0.9rem",
              color: "#767676",
              marginBottom: "20px",
            }}
          >
            The complaint portal requires an internet connection to submit
            complaints and verify your identity. Please reconnect and try again.
          </p>

          <button
            className="btn"
            onClick={() => window.location.reload()}
            style={{ width: "auto", padding: "8px 24px" }}
          >
            ↻ RETRY CONNECTION
          </button>
        </div>
      </div>
    </main>
  );
}

