import type { FormattedComplaint } from "@/lib/complaints-query";

interface CommentCardProps {
  complaint: FormattedComplaint;
}

export function CommentCard({ complaint }: CommentCardProps) {
  return (
    <article className="card">
      {/* ── Meal, date and id ─────────────────────────────────────── */}
      <div className="card-head">
        <div className="row">
          <span className="tag tag-ink">{complaint.mealLabel}</span>
          <span className="tag">Submitted: {complaint.formattedTime}</span>
        </div>
        <span className="mono muted">ID #{complaint.id}</span>
      </div>

      <div className="stack">
        {/* ── Complaint content ──────────────────────────────────── */}
        <p className="pre">
          {complaint.complaintText}
        </p>

        {/* ── Submitted by ───────────────────────────────────────── */}
        <div className="row small">
          <span>
            <strong>{complaint.nameSnapshot}</strong> ({complaint.blockRoomSnapshot})
          </span>
          <span className="muted">Roll: {complaint.rollNumber}</span>
          <span className="muted">
            {complaint.yearOfStudySnapshot}, {complaint.courseSnapshot}
          </span>
        </div>
      </div>
    </article>
  );
}
