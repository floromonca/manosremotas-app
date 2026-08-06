"use client";

import { useState } from "react";
import styles from "./EstimateResponseForm.module.css";

type ResponseAction =
  | "approved"
  | "changes_requested"
  | "declined";

type ApiResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  action?: ResponseAction;
};

export function EstimateResponseForm({
  token,
  defaultName,
  defaultEmail,
}: {
  token: string;
  defaultName?: string | null;
  defaultEmail?: string | null;
}) {
  const [action, setAction] =
    useState<ResponseAction | null>(null);

  const [responderName, setResponderName] = useState(
    defaultName || "",
  );

  const [responderEmail, setResponderEmail] = useState(
    defaultEmail || "",
  );

  const [comment, setComment] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const requiresComment = action === "changes_requested";
  const requiresConfirmation =
    action === "approved" || action === "declined";

  function selectAction(nextAction: ResponseAction) {
    setAction(nextAction);
    setErrorMessage("");
    setConfirmed(false);
  }

  async function submitResponse(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setErrorMessage("");

    if (!action) {
      setErrorMessage(
        "Choose whether you approve, request changes, or decline.",
      );
      return;
    }

    if (!responderName.trim()) {
      setErrorMessage("Enter your name.");
      return;
    }

    if (!responderEmail.trim()) {
      setErrorMessage("Enter your email address.");
      return;
    }

    if (requiresComment && !comment.trim()) {
      setErrorMessage(
        "Describe the changes you would like the provider to make.",
      );
      return;
    }

    if (requiresConfirmation && !confirmed) {
      setErrorMessage(
        action === "approved"
          ? "Confirm that you approve this Estimate as presented."
          : "Confirm that you want to decline this Estimate.",
      );
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/estimate-review/${encodeURIComponent(token)}/respond`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          cache: "no-store",
          body: JSON.stringify({
            action,
            responderName,
            responderEmail,
            comment,
          }),
        },
      );

      const result =
        (await response.json().catch(() => null)) as
          | ApiResponse
          | null;

      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error ||
            "Your response could not be recorded.",
        );
      }

      const recordedAction = result.action || action;

      const fallbackMessage =
        recordedAction === "approved"
          ? "Thank you. The Estimate has been approved."
          : recordedAction === "changes_requested"
            ? "Your requested changes were sent to the provider."
            : "Thank you. The Estimate has been declined.";

      setSuccessMessage(result.message || fallbackMessage);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Your response could not be recorded.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (successMessage) {
    return (
      <section className={styles.success}>
        <div className={styles.successTitle}>
          Response recorded
        </div>
        <div className={styles.successMessage}>
          {successMessage}
        </div>
      </section>
    );
  }

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div className={styles.eyebrow}>
          Customer response
        </div>

        <h2 className={styles.title}>
          Review and respond to this Estimate
        </h2>

        <p className={styles.description}>
          Review the scope, pricing, and terms below, then choose
          the appropriate response.
        </p>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          onClick={() => selectAction("approved")}
          disabled={submitting}
          className={[
            styles.actionButton,
            action === "approved"
              ? styles.approvedSelected
              : "",
          ].join(" ")}
        >
          Approve Estimate
        </button>

        <button
          type="button"
          onClick={() => selectAction("changes_requested")}
          disabled={submitting}
          className={[
            styles.actionButton,
            action === "changes_requested"
              ? styles.changesSelected
              : "",
          ].join(" ")}
        >
          Request Changes
        </button>

        <button
          type="button"
          onClick={() => selectAction("declined")}
          disabled={submitting}
          className={[
            styles.actionButton,
            action === "declined"
              ? styles.declinedSelected
              : "",
          ].join(" ")}
        >
          Decline Estimate
        </button>
      </div>

      {action && (
        <form className={styles.form} onSubmit={submitResponse}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span className={styles.label}>
                Name <span className={styles.required}>*</span>
              </span>

              <input
                type="text"
                value={responderName}
                onChange={(event) =>
                  setResponderName(event.target.value)
                }
                autoComplete="name"
                maxLength={200}
                disabled={submitting}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>
                Email <span className={styles.required}>*</span>
              </span>

              <input
                type="email"
                value={responderEmail}
                onChange={(event) =>
                  setResponderEmail(event.target.value)
                }
                autoComplete="email"
                maxLength={320}
                disabled={submitting}
                className={styles.input}
              />
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.label}>
              {requiresComment
                ? "Requested changes"
                : action === "declined"
                  ? "Reason or comment"
                  : "Comment"}
              {requiresComment && (
                <span className={styles.required}> *</span>
              )}
            </span>

            <textarea
              value={comment}
              onChange={(event) =>
                setComment(event.target.value)
              }
              maxLength={5000}
              disabled={submitting}
              className={styles.textarea}
              placeholder={
                requiresComment
                  ? "Describe the changes you would like."
                  : action === "declined"
                    ? "Optionally explain why you are declining."
                    : "Optional comment for the provider."
              }
            />

            <span className={styles.help}>
              Maximum 5,000 characters.
            </span>
          </label>

          {requiresConfirmation && (
            <label className={styles.confirmation}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) =>
                  setConfirmed(event.target.checked)
                }
                disabled={submitting}
                className={styles.checkbox}
              />

              <span>
                {action === "approved"
                  ? "I confirm that I reviewed the scope, pricing, and terms and approve this Estimate as presented."
                  : "I confirm that I want to decline this Estimate."}
              </span>
            </label>
          )}

          {errorMessage && (
            <div className={styles.error} role="alert">
              {errorMessage}
            </div>
          )}

          <div className={styles.submitRow}>
            <button
              type="submit"
              disabled={submitting}
              className={[
                styles.submitButton,
                action === "approved"
                  ? styles.submitApproved
                  : action === "changes_requested"
                    ? styles.submitChanges
                    : styles.submitDeclined,
              ].join(" ")}
            >
              {submitting
                ? "Submitting response..."
                : action === "approved"
                  ? "Confirm Approval"
                  : action === "changes_requested"
                    ? "Send Change Request"
                    : "Confirm Decline"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
