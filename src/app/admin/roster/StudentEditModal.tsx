"use client";

import { useActionState } from "react";
import { updateStudentAction, type StudentActionState } from "@/actions/roster-actions";
import type { Student } from "@/db/schema";

interface StudentEditModalProps {
  student: Student;
  onClose: () => void;
}

const initialState: StudentActionState = {};

const twoColumns = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
  gap: "var(--space-sm)",
} as const;

export function StudentEditModal({ student, onClose }: StudentEditModalProps) {
  const [state, action, isPending] = useActionState(
    updateStudentAction,
    initialState
  );

  return (
    <div className="scrim">
      <div
        className="dialog card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-student-title"
      >
        <div className="card-head">
          <h2 id="edit-student-title">Edit student: {student.rollNumber}</h2>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-quiet btn-sm"
          >
            Close
          </button>
        </div>

        <form action={action} className="form">
          <input type="hidden" name="studentId" value={student.id} />

          {state.error && <div className="alert alert-error">{state.error}</div>}
          {state.success && (
            <div className="alert alert-success stack">
              <strong>{state.message}</strong>
              <div className="actions">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn btn-sm"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="edit-name">Full name</label>
            <input
              id="edit-name"
              name="name"
              type="text"
              defaultValue={student.name}
              required
            />
          </div>

          <div style={twoColumns}>
            <div className="field">
              <label htmlFor="edit-block">Block (A-D)</label>
              <select
                id="edit-block"
                name="block"
                defaultValue={student.block}
              >
                <option value="A">Block A</option>
                <option value="B">Block B</option>
                <option value="C">Block C</option>
                <option value="D">Block D</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="edit-room">Room number</label>
              <input
                id="edit-room"
                name="roomNumber"
                type="text"
                defaultValue={student.roomNumber}
                required
              />
            </div>
          </div>

          <div style={twoColumns}>
            <div className="field">
              <label htmlFor="edit-course">Course</label>
              <input
                id="edit-course"
                name="course"
                type="text"
                defaultValue={student.course}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="edit-year">Year of joining</label>
              <input
                id="edit-year"
                name="yearOfJoining"
                type="number"
                defaultValue={student.yearOfJoining}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="edit-active">Account status</label>
            <select
              id="edit-active"
              name="isActive"
              defaultValue={student.isActive ? "true" : "false"}
            >
              <option value="true">Active (Can submit complaints)</option>
              <option value="false">Inactive / Alum (Deactivated)</option>
            </select>
          </div>

          <div className="actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPending}
            >
              {isPending ? "Saving..." : "Save changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
