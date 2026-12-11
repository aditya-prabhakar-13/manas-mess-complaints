import { redirect } from "next/navigation";
import Link from "next/link";
import { getCanteenSession } from "@/lib/auth";
import { CanteenLoginForm } from "./CanteenLoginForm";

export const dynamic = "force-dynamic";

export default async function CanteenLoginPage() {
  const session = await getCanteenSession();
  if (session) {
    redirect("/canteen/desk");
  }

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "460px" }}>
        {/* ── Banner ──────────────────────────────────────────────── */}
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">CANTEEN STAFF LOGIN</div>
        </div>

        {/* ── Login Card ──────────────────────────────────────────── */}
        <div className="card">
          <div className="card-header">
            <span>CANTEEN STAFF ACCESS</span>
          </div>

          <CanteenLoginForm />
        </div>

        <div
          style={{
            textAlign: "center",
            marginTop: "16px",
            fontSize: "0.85rem",
          }}
        >
          <Link
            href="/"
            style={{
              color: "#767676",
              textDecoration: "none",
            }}
          >
            ← Boarder Home
          </Link>
        </div>
      </div>
    </main>
  );
}
