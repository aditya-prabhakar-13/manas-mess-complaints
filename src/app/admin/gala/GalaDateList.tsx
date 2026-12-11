"use client";

import { useActionState } from "react";
import type { GalaDate } from "@/db/schema";
import { formatISTDateTime } from "@/lib/date-utils";
import {
  addGalaDateAction,
  removeGalaDateAction,
  type GalaActionState,
} from "@/actions/gala-manage";

interface GalaDateListProps {
  dates: GalaDate[];
}

const initialState: GalaActionState = {};

export function GalaDateList({ dates }: GalaDateListProps) {
  const [addState, addAction, isAdding] = useActionState(
    addGalaDateAction,
    initialState
  );

  return (
    <div className="stack-l">
      {/* Schedule a new gala date */}
      <section className="panel">
        <div className="card-head">
          <h2>Schedule special gala dinner</h2>
        </div>

        <div className="stack">
          <p className="muted small">
            On scheduled Gala dates, Dinner is dynamically replaced by Gala Dinner in the boarder complaint form and backend validation.
          </p>

          <form action={addAction} className="form" style={{ maxWidth: "30rem" }}>
            {addState.error && <div className="alert alert-error">{addState.error}</div>}
            {addState.success && (
              <div className="alert alert-success">
                Gala Dinner date scheduled successfully.
              </div>
            )}

            <div className="field">
              <label htmlFor="gala-date">Gala dinner date (YYYY-MM-DD)</label>
              <input
                id="gala-date"
                name="galaDate"
                type="date"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="gala-desc">Description (optional)</label>
              <input
                id="gala-desc"
                name="description"
                type="text"
                placeholder="e.g. Diwali Special Gala Dinner, Farewell Feast"
              />
            </div>

            <div className="actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isAdding}
              >
                {isAdding ? "Saving..." : "Add gala dinner date"}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Scheduled dates */}
      <section className="card">
        <div className="card-head">
          <h2>Scheduled gala dates ({dates.length})</h2>
        </div>

        {dates.length === 0 ? (
          <div className="empty">No gala dinner dates scheduled.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date (IST)</th>
                  <th scope="col">Description</th>
                  <th scope="col">Added on</th>
                  <th scope="col" className="right">Action</th>
                </tr>
              </thead>
              <tbody>
                {dates.map((d) => (
                  <tr key={d.id}>
                    <td className="nowrap">
                      <strong>{d.galaDate}</strong>
                    </td>
                    <td>
                      {d.description || <span className="muted">No description</span>}
                    </td>
                    <td className="muted nowrap">{formatISTDateTime(d.createdAt)}</td>
                    <td className="right">
                      <form action={removeGalaDateAction}>
                        <input type="hidden" name="dateId" value={d.id} />
                        <button
                          type="submit"
                          className="btn btn-danger btn-sm"
                        >
                          Delete
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
