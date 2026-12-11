"use client";

import { useActionState, useState } from "react";
import { createSmcUserAction, type SmcManageState } from "@/actions/smc-manage";

const initialState: SmcManageState = {};

export function CreateSmcModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [state, action, isPending] = useActionState(
    createSmcUserAction,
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
        className="btn btn-primary"
      >
        Provision new SMC member
      </button>

      {isOpen && (
        <div className="scrim">
          <div
            className="dialog card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-smc-title"
          >
            <div className="card-head">
              <h2 id="create-smc-title">Provision SMC account</h2>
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
                      <dd>{state.rollNumber}</dd>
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
                  <label htmlFor="smc-roll">Member roll number</label>
                  <input
                    id="smc-roll"
                    name="rollNumber"
                    type="text"
                    required
                    placeholder="e.g. 240101001 or SMC2026"
                  />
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
