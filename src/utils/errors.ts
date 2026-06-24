export interface ErrorContext {
  [key: string]: unknown;
}

export class AutomationError extends Error {
  public readonly context: ErrorContext;

  constructor(
    message: string,
    name: string,
    context: ErrorContext = {},
    cause?: unknown,
  ) {
    super(message);
    this.name = name;
    this.context = context;

    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export class BrowserLaunchError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "BrowserLaunchError", context, cause);
  }
}

export class NavigationError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "NavigationError", context, cause);
  }
}

export class TimeoutAutomationError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "TimeoutAutomationError", context, cause);
  }
}

export class ElementNotFoundError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "ElementNotFoundError", context, cause);
  }
}

export class FieldInteractionError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "FieldInteractionError", context, cause);
  }
}

export class FormReadinessError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "FormReadinessError", context, cause);
  }
}

export class SubmissionVerificationError extends AutomationError {
  constructor(message: string, context: ErrorContext = {}, cause?: unknown) {
    super(message, "SubmissionVerificationError", context, cause);
  }
}

export function isTimeoutLikeError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const value = `${error.name} ${error.message}`.toLowerCase();
  return value.includes("timeout");
}

export function toAutomationError(
  error: unknown,
  defaultMessage: string,
  context: ErrorContext = {},
): AutomationError {
  if (error instanceof AutomationError) {
    return error;
  }

  if (isTimeoutLikeError(error)) {
    return new TimeoutAutomationError(defaultMessage, context, error);
  }

  if (error instanceof Error) {
    return new AutomationError(defaultMessage, "AutomationError", context, error);
  }

  return new AutomationError(defaultMessage, "AutomationError", {
    ...context,
    rawError: error,
  });
}
