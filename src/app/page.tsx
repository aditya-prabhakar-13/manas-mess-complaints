import { redirect } from "next/navigation";
import Link from "next/link";
import { getBoarderSession } from "@/lib/auth";
import { logoutBoarderAction } from "@/actions/boarder-auth";

export const dynamic = "force-dynamic";

const choiceStyle = {
  display: "flex",
  flexDirection: "column" as const,
  alignItems: "center",
  justifyContent: "center",
  gap: "4px",
  textDecoration: "none",
  minHeight: "64px",
  padding: "12px 16px",
};

const choiceDescStyle = {
  fontSize: "0.85rem",
  letterSpacing: "0.04em",
  textTransform: "none" as const,
};

export default async function HomePage() {
  const session = await getBoarderSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "480px" }}>
        {/* ── Banner ──────────────────────────────────────────────── */}
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">BOARDER PORTAL</div>
        </div>

        {/* ── Chooser Card ────────────────────────────────────────── */}
        <div className="card">
          <div className="card-header">
            <span>WHAT DO YOU NEED?</span>
          </div>

          <div
            style={{
              fontSize: "0.95rem",
              marginBottom: "16px",
              paddingBottom: "8px",
              borderBottom: "1px dashed #767676",
            }}
          >
            <span style={{ color: "#767676" }}>SIGNED IN: </span>
            <strong>
              {session.name} · {session.blockRoom}
            </strong>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <Link href="/feedback" className="btn" style={choiceStyle}>
              <span>MANAS MESS FEEDBACK</span>
              <span style={choiceDescStyle}>Report a mess meal issue to SMC</span>
            </Link>

            {/* Plain <a>: /canteen needs a full load for its inline live-total script. */}
            <a href="/canteen" className="btn" style={choiceStyle}>
              <span>CANTEEN FOOD ORDERING</span>
              <span style={choiceDescStyle}>
                Order from the canteen · Pay on Delivery
              </span>
            </a>
          </div>

          <form
            action={logoutBoarderAction}
            style={{ width: "100%", marginTop: "20px" }}
          >
            <button
              type="submit"
              className="btn btn-outline"
              style={{ minHeight: "44px", width: "100%" }}
            >
              LOG OUT
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
