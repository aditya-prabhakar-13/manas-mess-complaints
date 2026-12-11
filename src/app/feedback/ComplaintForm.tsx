"use client";

import { useActionState, useState } from "react";
import { submitComplaintAction, type ComplaintFormState } from "@/actions/complaints";
import type { MealOption } from "@/lib/gala";

const initialState: ComplaintFormState = {};

interface ComplaintFormProps {
  mealOptions: MealOption[];
  isGalaDay: boolean;
}

export function ComplaintForm({ mealOptions, isGalaDay }: ComplaintFormProps) {
  const [state, action, isPending] = useActionState(
    submitComplaintAction,
    initialState
  );
  const [charCount, setCharCount] = useState(0);

  return (
    <form action={action} className="form">
      {/* ── Error Banner ────────────────────────────────────────────── */}
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}

      {/* ── Meal Selection ─────────────────────────────────────────── */}
      <fieldset className="field">
        <legend>Select meal</legend>

        {isGalaDay && (
          <p className="alert alert-success small">
            Gala dinner active today: dinner is replaced.
          </p>
        )}

        <div className="seg">
          {mealOptions.map((option, idx) => (
            <label key={option.id}>
              <input
                type="radio"
                name="meal"
                value={option.value}
                defaultChecked={idx === 0}
                required
              />
              {option.label}
              {option.isGala && <span className="tag tag-pink">Special</span>}
            </label>
          ))}
        </div>
      </fieldset>

      {/* ── Complaint Text Area ─────────────────────────────────────── */}
      <div className="field">
        <label htmlFor="complaint-text">Complaint details</label>
        <textarea
          id="complaint-text"
          name="text"
          rows={6}
          minLength={10}
          maxLength={2000}
          required
          placeholder="Describe the issue with the mess food in detail (quality, taste, hygiene, quantity, foreign objects, cold food, etc.)"
          onChange={(e) => setCharCount(e.target.value.length)}
        />
        <div className="counter">
          <span>Min 10, max 2000 chars</span>
          <span
            id="char-counter-display"
            className={charCount < 10 || charCount > 2000 ? undefined : "is-ok"}
          >
            <span id="char-count">{charCount}</span> / 2000
          </span>
        </div>
      </div>

      {/* ── Honeypot Anti-Spam Trap ─────────────────────────────────── */}
      <div className="visually-hidden" aria-hidden="true">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {/* ── Submit Button ───────────────────────────────────────────── */}
      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={isPending}
        aria-busy={isPending}
      >
        {isPending ? "Recording complaint…" : "Submit complaint"}
      </button>

      {/* ── Inline Vanilla Micro-Counter (<200 bytes fallback) ───────── */}
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(){var t=document.getElementById('complaint-text'),c=document.getElementById('char-count');if(t&&c){t.addEventListener('input',function(e){c.textContent=e.target.value.length;});}})();`,
        }}
      />
    </form>
  );
}
