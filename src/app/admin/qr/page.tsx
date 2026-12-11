import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { generatePortalQrSvg } from "@/lib/qr-generator";
import { AdminNav } from "../AdminNav";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

interface AdminQrPageProps {
  searchParams: Promise<{
    table?: string;
  }>;
}

export default async function AdminQrPage({ searchParams }: AdminQrPageProps) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const params = await searchParams;
  const tableNumber = params.table?.trim() || "";

  const portalUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://manas-mess.iitg.ac.in";

  const qrSvg = await generatePortalQrSvg(portalUrl);

  return (
    <>
      <AdminNav currentPath="/admin/qr" session={session} />
      <main id="main" className="page">
        <style>{`
          @media print {
            .page {
              padding: 0 !important;
            }
            .no-print {
              display: none !important;
            }
            .qr-grid {
              display: block !important;
            }
            .print-card-wrapper {
              margin: var(--space-xl) auto !important;
              max-width: 30rem !important;
              box-shadow: none !important;
              border: 4px solid var(--color-ink) !important;
              break-inside: avoid;
              page-break-inside: avoid;
            }
          }
        `}</style>

        <div className="wrap wrap-m">
          {/* Screen-only heading and table number form */}
          <div className="no-print">
            <div className="page-head">
              <div>
                <h1>Dining table QR generator</h1>
              </div>
              <div className="actions">
                <PrintButton />
              </div>
            </div>

            <div className="panel" style={{ marginBottom: "var(--space-lg)" }}>
              <form method="get" action="/admin/qr" className="form">
                <div className="field">
                  <label htmlFor="qr-table">Customize table number (optional)</label>
                  <input
                    id="qr-table"
                    type="text"
                    name="table"
                    defaultValue={tableNumber}
                    placeholder="e.g. 14, B-02, High Table"
                  />
                  <p className="hint">
                    Leave blank to generate a generic &ldquo;All tables&rdquo; card, or enter a specific table number before printing.
                  </p>
                </div>
                <div className="actions">
                  <button type="submit" className="btn">
                    Update card
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Printable dining table standee card */}
          <div className="grid qr-grid">
            <article
              className="card print-card-wrapper stack"
              style={{ textAlign: "center" }}
            >
              <div>
                <h2>Manas Hostel Mess</h2>
                <p className="strong">Feedback & complaint portal</p>
              </div>

              <hr className="rule" />

              <div>
                <span className="tag tag-ink">
                  {tableNumber ? `Dining table: ${tableNumber}` : "All dining tables"}
                </span>
              </div>

              {/* Centered SVG QR code (inline sizing kept for print) */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  maxWidth: "280px",
                  width: "100%",
                  marginInline: "auto",
                }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />

              <div className="stack" style={{ gap: "var(--space-2xs)" }}>
                <h3>Scan with any phone camera</h3>
                <p className="small">
                  Submit food, cleanliness, and service complaints directly to the Services Managing Committee (SMC). Instant verification via hostel roll number.
                </p>
              </div>

              <hr className="rule" />

              <p className="mono muted">{portalUrl}</p>
            </article>
          </div>
        </div>
      </main>
    </>
  );
}
