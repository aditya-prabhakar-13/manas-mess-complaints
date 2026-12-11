"use client";

import { useActionState, useEffect } from "react";
import {
  softDeleteComplaintAction,
  type ModerationActionState,
} from "@/actions/complaint-moderation";

interface SoftDeleteModalProps {
  complaintId: number;
  rollNumber: string;
  name: string;
  onClose: () => void;
}

const initialState: ModerationActionState = {};

export function SoftDeleteModal({
  complaintId,
  rollNumber,
  name,
  onClose,
}: SoftDeleteModalProps) {
  const [state, action, isPending] = useActionState(
    softDeleteComplaintAction,
    initialState
  );

  useEffect(() => {
    if (state.success) {
      onClose();
    }
  }, [state.success, onClose]);

  const titleId = `soft-delete-title-${complaintId}`;

  return (
    <div className="scrim">
      <div
        className="dialog card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="card-head">
          <h2 id={titleId}>Soft-delete complaint #{complaintId}</h2>
          <button type="button" onClick={onClose} className="btn btn-sm btn-quiet">
            Close
          </button>
        </div>

        <div className="stack">
          <p className="muted small">
            Target: <strong>{name}</strong> ({rollNumber}). This complaint will be hidden from the public feed and SMC triage views.
          </p>

          <form action={action} className="form">
            <input type="hidden" name="complaintId" value={complaintId} />

            {state.error && (
              <div className="alert alert-error" role="alert">
                {state.error}
              </div>
            )}

            <div className="field">
              <label htmlFor="delete-reason">
                Reason for removal (mandatory, min 5 chars)
              </label>
              <textarea
                id="delete-reason"
                name="reason"
                required
                rows={3}
                placeholder="e.g. Abusive profanity, false submission, spam test..."
              />
            </div>

            <div className="actions">
              <button
                type="submit"
                className="btn btn-danger"
                disabled={isPending}
                aria-busy={isPending}
              >
                {isPending ? "Deleting..." : "Confirm soft-delete"}
              </button>
              <button type="button" onClick={onClose} className="btn">
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
