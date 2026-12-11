"use client";

import { useActionState, useState } from "react";
import { createCanteenUserAction, type CanteenManageState } from "@/actions/canteen-manage";

const initialState: CanteenManageState = {};

export function CreateCanteenModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [state, action, isPending] = useActionState(
    createCanteenUserAction,
    initialState
  );
  const [copied, setCopied] = useState(false);

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="btn btn-ink"
      >
        Provision new canteen staff
      </button>

      {isOpen && (
        <div className="scrim">
          <div
            className="dialog card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-canteen-title"
          >
            <div className="card-head">
              <h2 id="create-canteen-title">Provision canteen account</h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="btn btn-quiet btn-sm"
              >
                Close
              </button>
            </div>

            {state.success && state.generatedPassword ? (
              <div className="stack">
                <div className="alert stack" role="status">
                  <p>
                    <strong>Copy this password now.</strong>
                    It is hashed and will never be shown again.
                  </p>
                  <dl className="kv">
                    <div>
                      <dt>Account created</dt>
                      <dd>{state.username}</dd>
                    </div>
                    <div>
                      <dt>Staff login URL</dt>
                      <dd className="mono">/canteen/login</dd>
                    </div>
                    <div>
                      <dt>One-time temporary password</dt>
                      <dd className="mono big">
                        {state.generatedPassword}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => handleCopy(state.generatedPassword!)}
                    className="btn btn-primary"
                  >
                    {copied ? "Copied!" : "Copy password"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="btn"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form action={action} className="form">
                {state.error && <div className="alert alert-error">{state.error}</div>}

                <div className="field">
                  <label htmlFor="canteen-username">Staff username</label>
                  <input
                    id="canteen-username"
                    name="username"
                    type="text"
                    required
                    autoComplete="off"
                    placeholder="e.g. canteen.ravi"
                  />
                  <p className="hint">3 to 30 characters: a-z 0-9 . _ -</p>
                  <p className="hint">A secure 10-character password will be auto-generated.</p>
                </div>

                <div className="actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isPending}
                  >
                    {isPending ? "Generating..." : "Generate account"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="btn"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
