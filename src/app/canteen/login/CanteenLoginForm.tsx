"use client";

import { useActionState } from "react";
import { loginCanteenAction, type CanteenLoginState } from "@/actions/canteen-auth";

const initialState: CanteenLoginState = {};

export function CanteenLoginForm() {
  const [state, action, isPending] = useActionState(
    loginCanteenAction,
    initialState
  );

  return (
    <form action={action} className="form">
      {state.error && (
        <div className="alert alert-error" role="alert">
          <div style={{ fontWeight: "bold", marginBottom: "4px" }}>
            [LOGIN ERROR]
          </div>
          <div>{state.error}</div>
        </div>
      )}

      <div className="field">
        <label htmlFor="canteen-username">USERNAME</label>
        <input
          id="canteen-username"
          type="text"
          name="username"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="e.g. canteen1"
        />
      </div>

      <div className="field">
        <label htmlFor="canteen-password">PASSWORD</label>
        <input
          id="canteen-password"
          type="password"
          name="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
        />
      </div>

      <button
        type="submit"
        className="btn"
        disabled={isPending}
        style={{ minHeight: "48px", marginTop: "8px" }}
      >
        {isPending ? "AUTHENTICATING..." : "CANTEEN LOGIN"}
      </button>
    </form>
  );
}
