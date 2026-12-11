"use client";

import { useActionState, useState } from "react";
import type { SmcUser } from "@/db/schema";
import { formatISTDateTime } from "@/lib/date-utils";
import {
  resetSmcPasswordAction,
  toggleSmcStatusAction,
  type SmcManageState,
} from "@/actions/smc-manage";

interface SmcManageListProps {
  users: SmcUser[];
}

const initialState: SmcManageState = {};

export function SmcManageList({ users }: SmcManageListProps) {
  const [resetState, resetAction, isResetting] = useActionState(
    resetSmcPasswordAction,
    initialState
  );
  const [copied, setCopied] = useState(false);

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>Existing SMC accounts ({users.length})</h2>
      </div>

      <div className="stack">
        {resetState.success && resetState.generatedPassword && (
          <div className="alert stack" role="status">
            <p>
              <strong>Password reset successful for: {resetState.rollNumber}</strong>
            </p>
            <dl className="kv">
              <div>
                <dt>New one-time temporary password</dt>
                <dd className="mono big">
                  {resetState.generatedPassword}
                </dd>
              </div>
            </dl>
            <div className="actions">
              <button
                type="button"
                onClick={() => handleCopy(resetState.generatedPassword!)}
                className="btn btn-sm"
              >
                {copied ? "Copied!" : "Copy password"}
              </button>
            </div>
          </div>
        )}

        {users.length === 0 ? (
          <div className="empty">No SMC accounts provisioned yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Roll no</th>
                  <th scope="col">Created (IST)</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.rollNumber}</strong>
                    </td>
                    <td className="muted nowrap">{formatISTDateTime(u.createdAt)}</td>
                    <td>
                      {u.isActive ? (
                        <span className="tag tag-lime">Active</span>
                      ) : (
                        <span className="tag tag-error">Deactivated</span>
                      )}
                    </td>
                    <td>
                      <div className="actions" style={{ justifyContent: "flex-end" }}>
                        <form action={resetAction}>
                          <input type="hidden" name="userId" value={u.id} />
                          <button
                            type="submit"
                            disabled={isResetting}
                            className="btn btn-sm"
                          >
                            Reset password
                          </button>
                        </form>

                        <form action={toggleSmcStatusAction}>
                          <input type="hidden" name="userId" value={u.id} />
                          <button
                            type="submit"
                            className={u.isActive ? "btn btn-danger btn-sm" : "btn btn-sm"}
                          >
                            {u.isActive ? "Deactivate" : "Activate"}
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
