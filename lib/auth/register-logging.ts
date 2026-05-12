/**
 * Structured logs for registration — no raw email, passwords, or tokens.
 */

export type RegisterLogOutcome =
  | "attempt"
  | "success"
  | "conflict_email"
  | "conflict_auth_duplicate"
  | "auth_create_failed"
  | "db_unique_violation"
  | "rollback_step_failed"
  | "rollback_complete";

export function logRegisterEvent(
  outcome: RegisterLogOutcome,
  fields: Record<string, string | number | boolean | undefined> = {},
) {
  console.info(
    JSON.stringify({
      event: "auth_register",
      outcome,
      ...fields,
    }),
  );
}
