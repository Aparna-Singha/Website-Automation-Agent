import type {
  DetectedElement,
  DetectionConfidenceLevel,
  DetectionStrategy,
} from "./ElementDetector";
import type { FieldKey } from "./Planner";

export type AgentActionStatus = "succeeded" | "failed" | "skipped";
export type BrowserStatus = "OPEN" | "CLOSED";
export type AgentFinalStatus = "SUCCESS" | "PARTIAL_SUCCESS" | "FAILED";
export type AgentTaskLifecycleStatus =
  | "NOT_STARTED"
  | "RUNNING"
  | AgentFinalStatus;

export interface AgentAction {
  actionName: string;
  inputParameters: Record<string, unknown>;
  status: AgentActionStatus;
  timestamp: string;
  durationMs: number;
  screenshotPath?: string;
  errorMessage?: string;
}

export interface DetectedFieldSnapshot {
  fieldKey: FieldKey;
  friendlyName: string;
  strategy: DetectionStrategy;
  descriptor: string;
  confidenceLevel: DetectionConfidenceLevel;
  confidenceScore: number;
}

export interface FilledFieldSummary {
  fieldKey: FieldKey;
  strategy: DetectionStrategy;
  descriptor: string;
  confidenceLevel: DetectionConfidenceLevel;
  confidenceScore: number;
  value: string;
}

export interface VerificationFailure {
  fieldKey: FieldKey;
  expectedValue: string;
  actualValue: string;
}

export interface VerificationReport {
  attempted: boolean;
  succeeded: boolean;
  retried: boolean;
  retryCount: number;
  failures: VerificationFailure[];
}

export interface ExecutionReport {
  totalActions: number;
  successfulActions: number;
  failedActions: number;
  skippedActions: number;
  totalDurationMs: number;
  actions: AgentAction[];
}

export interface AgentMemoryState {
  currentUrl: string;
  browserStatus: BrowserStatus;
  lastScreenshotPath?: string;
  detectedFormFields: Partial<Record<FieldKey, DetectedFieldSnapshot>>;
  completedActions: string[];
  failedActions: string[];
  finalTaskStatus: AgentTaskLifecycleStatus;
}

export interface AgentRunResult {
  taskName: string;
  runId: string;
  targetUrl: string;
  logFilePath: string;
  screenshotDirectory: string;
  browserOpenedSuccessfully: boolean;
  navigationSucceeded: boolean;
  firstFieldDetected: boolean;
  descriptionFieldDetected: boolean;
  fieldsFilled: boolean;
  submitRequested: boolean;
  formSubmitted: boolean;
  submissionVerified: boolean;
  dryRun: boolean;
  screenshotPaths: string[];
  totalExecutionTimeMs: number;
  finalStatus: AgentFinalStatus;
  actions: AgentAction[];
  executionReport: ExecutionReport;
  decisionLog: string[];
  filledFields: FilledFieldSummary[];
  verification: VerificationReport;
  memoryState: AgentMemoryState;
  warnings: string[];
  completedAt: string;
  errorMessage?: string;
}

export function toDetectedFieldSnapshot(
  fieldKey: FieldKey,
  friendlyName: string,
  detected: DetectedElement,
): DetectedFieldSnapshot {
  return {
    fieldKey,
    friendlyName,
    strategy: detected.strategy,
    descriptor: detected.descriptor,
    confidenceLevel: detected.confidenceLevel,
    confidenceScore: detected.confidenceScore,
  };
}
