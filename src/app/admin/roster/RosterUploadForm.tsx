"use client";

import { useActionState, useState, useTransition } from "react";
import {
  previewRosterAction,
  commitRosterAction,
  type RosterPreviewState,
} from "@/actions/roster-actions";

const initialState: RosterPreviewState = {};

export function RosterUploadForm() {
  const [previewState, previewAction, isPreviewing] = useActionState(
    previewRosterAction,
    initialState
  );

  const [isCommitting, startTransition] = useTransition();
  const [commitResult, setCommitResult] = useState<{
    success?: boolean;
    error?: string;
    message?: string;
  } | null>(null);

  function handleCommit() {
    if (!previewState.rows || previewState.rows.length === 0) return;
    setCommitResult(null);

    startTransition(async () => {
      const res = await commitRosterAction(JSON.stringify(previewState.rows));
      setCommitResult(res);
    });
  }

  const hasFatalErrors = (previewState.errors?.length ?? 0) > 0;

  return (
    <div className="card">
      <div className="card-head">
        <h2>Bulk roster ingestion (CSV / XLSX)</h2>
      </div>

      <div className="stack">
        {/* File selection */}
        <form action={previewAction} className="form">
          <div className="field">
            <label htmlFor="roster-file">Roster spreadsheet</label>
            <input
              id="roster-file"
              type="file"
              name="rosterFile"
              accept=".csv, .xlsx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/csv"
              required
            />
            <p className="hint">
              Upload hostel student roster spreadsheet. Expected headers: Roll Number, Name, Block (A-D), Room, Course, Year of Joining. Missing students in new upload will be marked inactive (historical complaints are preserved).
            </p>
          </div>

          <div className="actions">
            <button
              type="submit"
              className={previewState.delta ? "btn" : "btn btn-primary"}
              disabled={isPreviewing}
            >
              {isPreviewing ? "Parsing file..." : "Inspect & preview"}
            </button>
          </div>
        </form>

        {/* Preview result and delta summary */}
        {previewState.error && (
          <div className="alert alert-error">{previewState.error}</div>
        )}

        {previewState.errors && previewState.errors.length > 0 && (
          <div
            className="alert alert-error"
            style={{ maxHeight: "40vh", overflowY: "auto" }}
          >
            <strong>Validation errors found ({previewState.errors.length})</strong>
            <ul className="small">
              {previewState.errors.map((e, idx) => (
                <li key={idx}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        {previewState.warnings && previewState.warnings.length > 0 && (
          <div
            className="alert"
            style={{ maxHeight: "30vh", overflowY: "auto" }}
          >
            <strong>Warnings ({previewState.warnings.length})</strong>
            <ul className="small muted">
              {previewState.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {previewState.delta && (
          <div className="panel stack">
            <h3>Roster delta breakdown</h3>

            <dl className="stats">
              <div className="stat">
                <dt>New</dt>
                <dd>{previewState.delta.toInsertCount}</dd>
              </div>
              <div className="stat">
                <dt>To update</dt>
                <dd>{previewState.delta.toUpdateCount}</dd>
              </div>
              <div className="stat">
                <dt>To deactivate</dt>
                <dd>{previewState.delta.toDeactivateCount}</dd>
              </div>
              <div className="stat">
                <dt>Unchanged</dt>
                <dd>{previewState.delta.unchangedCount}</dd>
              </div>
            </dl>

            {hasFatalErrors ? (
              <div className="alert">
                <strong>Commit blocked.</strong>
                Resolve validation errors in spreadsheet before applying.
              </div>
            ) : (
              <div className="actions">
                <button
                  type="button"
                  onClick={handleCommit}
                  disabled={isCommitting}
                  className="btn btn-primary"
                >
                  {isCommitting ? "Committing changes..." : "Confirm & commit roster update"}
                </button>
              </div>
            )}
          </div>
        )}

        {commitResult && (
          <div className={commitResult.success ? "alert alert-success" : "alert alert-error"}>
            {commitResult.message || commitResult.error}
          </div>
        )}
      </div>
    </div>
  );
}
