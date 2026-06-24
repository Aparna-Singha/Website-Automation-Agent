import { Locator } from "playwright";

import { Logger } from "../utils/logger";
import type {
  VerificationFailure,
  VerificationReport,
} from "./types";
import type { FieldKey } from "./Planner";

export interface VerifiableField {
  fieldKey: FieldKey;
  locator: Locator;
  expectedValue: string;
}

async function readLocatorValue(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return element.value;
    }

    return "";
  });
}

export class TaskVerifier {
  constructor(private readonly logger: Logger) {}

  public async verifyFields(
    fields: VerifiableField[],
  ): Promise<VerificationReport> {
    const failures = await this.collectFailures(fields);

    return {
      attempted: true,
      succeeded: failures.length === 0,
      retried: false,
      retryCount: 0,
      failures,
    };
  }

  public async verifyFieldsWithRetry(
    fields: VerifiableField[],
    recoverField: (fieldKey: FieldKey) => Promise<void>,
    maxRetryCount = 1,
  ): Promise<VerificationReport> {
    const firstPassFailures = await this.collectFailures(fields);

    if (firstPassFailures.length === 0) {
      this.logger.info("Task verification succeeded on the first attempt.");
      return {
        attempted: true,
        succeeded: true,
        retried: false,
        retryCount: 0,
        failures: [],
      };
    }

    this.logger.warn("Task verification failed; retrying failed field(s).", {
      failures: firstPassFailures,
      maxRetryCount,
    });

    let failures = firstPassFailures;

    for (let retryAttempt = 1; retryAttempt <= maxRetryCount; retryAttempt += 1) {
      for (const failure of failures) {
        await recoverField(failure.fieldKey);
      }

      failures = await this.collectFailures(fields);

      if (failures.length === 0) {
        this.logger.info("Task verification succeeded after retry.", {
          retryAttempt,
        });
        return {
          attempted: true,
          succeeded: true,
          retried: true,
          retryCount: retryAttempt,
          failures: [],
        };
      }
    }

    this.logger.error("Task verification still failed after retry.", {
      failures,
      maxRetryCount,
    });

    return {
      attempted: true,
      succeeded: false,
      retried: maxRetryCount > 0,
      retryCount: maxRetryCount,
      failures,
    };
  }

  private async collectFailures(
    fields: VerifiableField[],
  ): Promise<VerificationFailure[]> {
    const failures: VerificationFailure[] = [];

    for (const field of fields) {
      const actualValue = await readLocatorValue(field.locator);

      if (actualValue.trim() !== field.expectedValue.trim()) {
        failures.push({
          fieldKey: field.fieldKey,
          expectedValue: field.expectedValue,
          actualValue,
        });
      }
    }

    return failures;
  }
}
