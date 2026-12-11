"use client";

import { useActionState } from "react";
import { loginAdminAction, type AdminActionState } from "@/actions/admin-auth";

const initialState: AdminActionState = {};

export function AdminLoginForm() {
  const [state, action, isPending] = useActionState(
    loginAdminAction,
    initialState
  );

  return (
    <form action={action} className="form">
      {state.error && (
        <div className="alert alert-error" role="alert">
          <strong>Login error</strong>
          {state.error}
        </div>
      )}

      <div className="field">
        <label htmlFor="admin-username">Admin username</label>
        <input
          id="admin-username"
          type="text"
          name="username"
          required
          autoComplete="username"
          placeholder="admin"
        />
      </div>

      <div className="field">
        <label htmlFor="admin-password">Password</label>
        <input
          id="admin-password"
          type="password"
          name="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
        />
      </div>

      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={isPending}
        aria-busy={isPending}
      >
        {isPending ? "Authenticating..." : "Admin login"}
      </button>
    </form>
  );
}
