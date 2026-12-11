"use client";

import { useActionState } from "react";
import { loginSmcAction, type SmcLoginState } from "@/actions/smc-auth";

const initialState: SmcLoginState = {};

export function SmcLoginForm() {
  const [state, action, isPending] = useActionState(
    loginSmcAction,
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
        <label htmlFor="smc-roll">Roll number</label>
        <input
          id="smc-roll"
          type="text"
          name="rollNumber"
          required
          autoComplete="username"
          placeholder="e.g. SMC2026 or Student Roll"
        />
      </div>

      <div className="field">
        <label htmlFor="smc-password">Password</label>
        <input
          id="smc-password"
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
        {isPending ? "Authenticating..." : "SMC login"}
      </button>
    </form>
  );
}
