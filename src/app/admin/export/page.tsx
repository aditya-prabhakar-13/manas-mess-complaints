import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { AdminNav } from "../AdminNav";

export const dynamic = "force-dynamic";

interface ExportCardProps {
  title: string;
  description: string;
  type: string;
  countLabel?: string;
}

function ExportCard({ title, description, type, countLabel }: ExportCardProps) {
  return (
    <section className="card stack">
      <div className="card-head">
        <h2>{title}</h2>
        {countLabel && <span className="tag">{countLabel}</span>}
      </div>
      <p className="muted small">{description}</p>
      <div className="actions">
        <a href={`/api/admin/export?type=${type}&format=xlsx`} download className="btn btn-sm">
          Download Excel (XLSX)
        </a>
        <a href={`/api/admin/export?type=${type}&format=pdf`} download className="btn btn-sm">
          Download document (PDF)
        </a>
      </div>
    </section>
  );
}

export default async function AdminExportPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  return (
    <>
      <AdminNav currentPath="/admin/export" session={session} />
      <main id="main" className="page">
        <div className="wrap">
          <div className="page-head">
            <div>
              <h1>System data exports</h1>
              <p>
                Download complete, unfiltered database dumps and audit archives for administrative compliance, institutional records, and offline analysis. Exports are generated serverlessly in pure JavaScript.
              </p>
            </div>
          </div>

          <div className="grid">
            <ExportCard
              title="1. Complete complaints archive"
              description="Entire historical log of mess complaints across all meal slots, including archived complaints and soft-deleted entries with moderation audit trails."
              type="complaints"
              countLabel="Feed & archive"
            />

            <ExportCard
              title="2. Student resident roster"
              description="Full hostel roster containing all registered boarders, active/inactive tenancy statuses, room allocations, courses, and join years."
              type="roster"
              countLabel="Hostel residents"
            />

            <ExportCard
              title="3. Administrative audit trail"
              description="Immutable chronicle of all governance actions: roster uploads, manual student edits, SMC account creations/resets, Gala dates, and complaint deletions."
              type="audit"
              countLabel="Governance logs"
            />

            <ExportCard
              title="4. Security & authentication logs"
              description="Historical security access records, including recent login attempts, failure lockouts, and complaint submission rate-limiting logs with client IP addresses."
              type="logs"
              countLabel="Access logs"
            />
          </div>
        </div>
      </main>
    </>
  );
}
