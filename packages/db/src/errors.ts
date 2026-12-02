const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

/** A constraint name, or `{ prefix }` for names Prisma suffixes with a hash. */
export type ConstraintMatch = string | { prefix: string };

function matchesConstraint(name: unknown, match: ConstraintMatch): boolean {
  if (typeof name !== "string") return false;
  return typeof match === "string"
    ? name === match
    : name.startsWith(match.prefix);
}

// The Postgres runtime throws SqlQueryError with the driver's SQLSTATE and constraint name.
export function isUniqueViolation(
  error: unknown,
  constraint: ConstraintMatch,
): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "sqlState" in error &&
    error.sqlState === UNIQUE_VIOLATION &&
    "constraint" in error &&
    matchesConstraint(error.constraint, constraint)
  );
}

/**
 * Any foreign-key violation on the statement, without a constraint match:
 * the caller knows which relations the statement can break, so a name check
 * would add nothing.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "sqlState" in error &&
    error.sqlState === FOREIGN_KEY_VIOLATION
  );
}

/** A company still referenced by contacts or opportunities cannot be deleted. */
export class CompanyInUseError extends Error {
  constructor() {
    super("The company still has contacts or opportunities.");
    this.name = "CompanyInUseError";
  }
}

/** A stage still referenced by opportunities cannot be removed. */
export class StageInUseError extends Error {
  constructor() {
    super("The stage still has opportunities.");
    this.name = "StageInUseError";
  }
}

// Related-row validation inside the write transactions: a foreign key alone
// only checks existence, so a cross-workspace row would satisfy it. These
// errors are the db layer's verdict on a related id; oRPC handlers translate
// them into the shared NOT_FOUND errors.

/** The referenced company doesn't exist in this workspace. */
export class CompanyNotFoundError extends Error {
  constructor() {
    super("The company doesn't exist in this workspace.");
    this.name = "CompanyNotFoundError";
  }
}

/** The referenced contact doesn't exist in this workspace. */
export class ContactNotFoundError extends Error {
  constructor() {
    super("The contact doesn't exist in this workspace.");
    this.name = "ContactNotFoundError";
  }
}

/** The referenced stage doesn't exist in this workspace. */
export class StageNotFoundError extends Error {
  constructor() {
    super("The stage doesn't exist in this workspace.");
    this.name = "StageNotFoundError";
  }
}

/** The referenced conversation doesn't exist in this workspace. */
export class ConversationNotFoundError extends Error {
  constructor() {
    super("The conversation doesn't exist in this workspace.");
    this.name = "ConversationNotFoundError";
  }
}

/** A tag with the same name already exists in this workspace. */
export class TagExistsError extends Error {
  constructor() {
    super("A tag with this name already exists in this workspace.");
    this.name = "TagExistsError";
  }
}

/** The referenced tag doesn't exist in this workspace. */
export class TagNotFoundError extends Error {
  constructor() {
    super("The tag doesn't exist in this workspace.");
    this.name = "TagNotFoundError";
  }
}

/** The referenced custom field doesn't exist in this workspace. */
export class CustomFieldNotFoundError extends Error {
  constructor() {
    super("The custom field doesn't exist in this workspace.");
    this.name = "CustomFieldNotFoundError";
  }
}

/** The referenced task doesn't exist in this workspace. */
export class TaskNotFoundError extends Error {
  constructor() {
    super("The task doesn't exist in this workspace.");
    this.name = "TaskNotFoundError";
  }
}

/** The referenced task board doesn't exist in this workspace. */
export class TaskBoardNotFoundError extends Error {
  constructor() {
    super("The task board doesn't exist in this workspace.");
    this.name = "TaskBoardNotFoundError";
  }
}

/** Deleting it would leave the workspace without any task board. */
export class LastTaskBoardError extends Error {
  constructor() {
    super("This is the last task board; keep at least one.");
    this.name = "LastTaskBoardError";
  }
}

/** Deleting it would leave a board without any column. */
export class LastTaskColumnError extends Error {
  constructor() {
    super("A task board needs at least one column.");
    this.name = "LastTaskColumnError";
  }
}

/** One of the task's contacts doesn't exist in this workspace. */
export class TaskContactNotFoundError extends Error {
  constructor() {
    super("One of the task's contacts doesn't exist in this workspace.");
    this.name = "TaskContactNotFoundError";
  }
}

/** The referenced note doesn't exist in this workspace. */
export class NoteNotFoundError extends Error {
  constructor() {
    super("The note doesn't exist in this workspace.");
    this.name = "NoteNotFoundError";
  }
}

/** One of the note's contacts doesn't exist in this workspace. */
export class NoteContactNotFoundError extends Error {
  constructor() {
    super("One of the note's contacts doesn't exist in this workspace.");
    this.name = "NoteContactNotFoundError";
  }
}

/** The referenced member doesn't exist in this workspace. */
export class MemberNotFoundError extends Error {
  constructor() {
    super("The member doesn't exist in this workspace.");
    this.name = "MemberNotFoundError";
  }
}

/** The referenced smart list doesn't exist in this workspace. */
export class SmartListNotFoundError extends Error {
  constructor() {
    super("The smart list doesn't exist in this workspace.");
    this.name = "SmartListNotFoundError";
  }
}

/** The referenced import run doesn't exist in this workspace. */
export class ImportRunNotFoundError extends Error {
  constructor() {
    super("The import run doesn't exist in this workspace.");
    this.name = "ImportRunNotFoundError";
  }
}

/** An import run is already running; only one may be active per workspace. */
export class ImportRunActiveError extends Error {
  constructor() {
    super("An import run is already running in this workspace.");
    this.name = "ImportRunActiveError";
  }
}

/**
 * The merge request itself is invalid (a contact can't merge with itself, or
 * a field pick names a field that doesn't exist on the contact shape).
 */
export class MergeContactsError extends Error {
  constructor(readonly reason: "same-contact" | "unknown-field-pick") {
    super(
      reason === "same-contact"
        ? "A contact cannot be merged with itself."
        : "The merge picks contain a field that isn't a mergeable contact field.",
    );
    this.name = "MergeContactsError";
  }
}
