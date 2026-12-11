"use client";

import { useState } from "react";
import type { Complaint } from "@/db/schema";
import { formatISTDateTime } from "@/lib/date-utils";
import { MEAL_LABELS } from "@/lib/complaint-limits";
import { restoreComplaintAction } from "@/actions/complaint-moderation";
import { SoftDeleteModal } from "./SoftDeleteModal";

interface ModerationComplaintCardProps {
  complaint: Complaint;
}

export function ModerationComplaintCard({
  complaint,
}: ModerationComplaintCardProps) {
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const mealLabel = MEAL_LABELS[complaint.meal] ?? complaint.meal;

  return (
    <article className={complaint.isDeleted ? "panel stack" : "card stack"}>
      <div className="row between">
        <div>
          <strong>{complaint.nameSnapshot}</strong>{" "}
          <span>({complaint.blockRoomSnapshot})</span>
          <span className="muted small"> Roll: {complaint.rollNumber}</span>
        </div>
        <span className="muted small">
          {complaint.yearOfStudySnapshot}, {complaint.courseSnapshot}
        </span>
      </div>

      <div className="row">
        <span className="tag tag-ink">{mealLabel}</span>
        <span className="tag">Submitted: {formatISTDateTime(complaint.createdAt)}</span>
        <span className="muted small mono end">ID #{complaint.id}</span>
      </div>

      <p
        className={complaint.isDeleted ? "pre muted" : "pre"}
      >
        {complaint.isDeleted ? <del>{complaint.complaintText}</del> : complaint.complaintText}
      </p>

      <hr className="rule" />

      <div className="row between">
        {complaint.isDeleted ? (
          <div className="stack small" style={{ gap: "var(--space-2xs)" }}>
            <div className="row">
              <span className="tag tag-error">Soft-deleted</span>
              <span className="muted">
                By {complaint.deletedBy}
                {complaint.deletedAt ? ` on ${formatISTDateTime(complaint.deletedAt)}` : ""}
              </span>
            </div>
            <p className="muted">
              Reason: &ldquo;{complaint.deletedReason}&rdquo;
            </p>
          </div>
        ) : (
          <span className="tag tag-lime">Status: active feed</span>
        )}

        {complaint.isDeleted ? (
          <form action={restoreComplaintAction}>
            <input type="hidden" name="complaintId" value={complaint.id} />
            <button type="submit" className="btn btn-sm">
              Restore complaint
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            className="btn btn-sm btn-danger"
          >
            Soft delete…
          </button>
        )}
      </div>

      {showDeleteModal && (
        <SoftDeleteModal
          complaintId={complaint.id}
          rollNumber={complaint.rollNumber}
          name={complaint.nameSnapshot}
          onClose={() => setShowDeleteModal(false)}
        />
      )}
    </article>
  );
}
