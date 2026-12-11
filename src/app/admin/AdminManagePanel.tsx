"use client";

import { useActionState } from "react";
import {
  createSecondaryAdminAction,
  deactivateAdminAction,
  type AdminActionState,
} from "@/actions/admin-auth";
import type { Admin } from "@/db/schema";

interface AdminManagePanelProps {
  admins: Admin[];
  isSuperAdmin: boolean;
  currentAdminId: number;
}

const initialState: AdminActionState = {};

export function AdminManagePanel({
  admins,
  isSuperAdmin,
  currentAdminId,
}: AdminManagePanelProps) {
  const [createState, createAction, isCreating] = useActionState(
    createSecondaryAdminAction,
    initialState
  );

  const activeCount = admins.filter((a) => a.isActive).length;
  const canAddSecondary = isSuperAdmin && activeCount < 3;

  return (
    <section className="card">
      <div className="card-head">
        <h2>Administrator accounts ({activeCount}/3 active)</h2>
        <span className="muted small">Max 1 super admin + 2 secondary admins</span>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Username</th>
              <th>Role</th>
              <th>Status</th>
              <th className="right">Action</th>
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin.id} className={admin.isActive ? undefined : "muted"}>
                <td className="num">#{admin.id}</td>
                <td>
                  <strong>{admin.username}</strong>
                  {admin.id === currentAdminId && (
                    <span className="muted"> (you)</span>
                  )}
                </td>
                <td>
                  {admin.isSuperAdmin ? (
                    <span className="tag tag-ink">Super admin</span>
                  ) : (
                    <span>Secondary</span>
                  )}
                </td>
                <td>
                  {admin.isActive ? (
                    <span className="tag tag-lime">Active</span>
                  ) : (
                    <span className="tag">Deactivated</span>
                  )}
                </td>
                <td className="right">
                  {isSuperAdmin && !admin.isSuperAdmin && admin.isActive && (
                    <form action={deactivateAdminAction}>
                      <input type="hidden" name="adminId" value={admin.id} />
                      <button type="submit" className="btn btn-sm btn-danger">
                        Deactivate
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isSuperAdmin && (
        <>
          <hr className="rule" />
          <div className="stack">
            <h3>Provision secondary admin</h3>

            {!canAddSecondary ? (
              <p className="muted small">
                Admin capacity reached. Maximum 3 active admins permitted.
              </p>
            ) : (
              <form action={createAction} className="form">
                {createState.error && (
                  <div className="alert alert-error" role="alert">
                    {createState.error}
                  </div>
                )}
                {createState.success && (
                  <div className="alert alert-success" role="status">
                    Secondary admin created successfully.
                  </div>
                )}

                <div className="field">
                  <label htmlFor="sec-username">New admin username</label>
                  <input
                    id="sec-username"
                    name="username"
                    type="text"
                    required
                    placeholder="e.g. warden_manas"
                  />
                </div>

                <div className="field">
                  <label htmlFor="sec-password">Password</label>
                  <input
                    id="sec-password"
                    name="password"
                    type="password"
                    required
                    placeholder="Min 6 characters"
                  />
                </div>

                <div className="actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isCreating}
                    aria-busy={isCreating}
                  >
                    {isCreating ? "Creating..." : "Create secondary admin"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </section>
  );
}
