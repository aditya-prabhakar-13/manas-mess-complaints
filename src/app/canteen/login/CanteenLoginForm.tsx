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
          <strong>Login error</strong>
          <span>{state.error}</span>
        </div>
      )}

      <div className="field">
        <label htmlFor="canteen-username">Username</label>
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
        <label htmlFor="canteen-password">Password</label>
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
        className="btn btn-primary btn-block"
        disabled={isPending}
      >
        {isPending ? "Authenticating…" : "Canteen login"}
      </button>
    </form>
  );
}
