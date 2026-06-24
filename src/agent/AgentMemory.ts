import type { AgentAction, AgentFinalStatus, AgentMemoryState } from "./types";
import type { DetectedFieldSnapshot } from "./types";
import type { FieldKey } from "./Planner";

export class AgentMemory {
  private state: AgentMemoryState = {
    currentUrl: "about:blank",
    browserStatus: "CLOSED",
    detectedFormFields: {},
    completedActions: [],
    failedActions: [],
    finalTaskStatus: "NOT_STARTED",
  };

  public reset(): void {
    this.state = {
      currentUrl: "about:blank",
      browserStatus: "CLOSED",
      detectedFormFields: {},
      completedActions: [],
      failedActions: [],
      finalTaskStatus: "NOT_STARTED",
    };
  }

  public setTaskRunning(): void {
    this.state.finalTaskStatus = "RUNNING";
  }

  public setBrowserStatus(status: AgentMemoryState["browserStatus"]): void {
    this.state.browserStatus = status;
  }

  public setCurrentUrl(url: string): void {
    this.state.currentUrl = url;
  }

  public setLastScreenshotPath(path: string): void {
    this.state.lastScreenshotPath = path;
  }

  public setDetectedField(
    fieldKey: FieldKey,
    fieldSnapshot: DetectedFieldSnapshot,
  ): void {
    this.state.detectedFormFields[fieldKey] = fieldSnapshot;
  }

  public setFinalTaskStatus(status: AgentFinalStatus): void {
    this.state.finalTaskStatus = status;
  }

  public applyActionRecord(action: AgentAction): void {
    if (action.status === "succeeded") {
      this.state.completedActions.push(action.actionName);
    }

    if (action.status === "failed") {
      this.state.failedActions.push(action.actionName);
    }

    if (action.screenshotPath) {
      this.state.lastScreenshotPath = action.screenshotPath;
    }
  }

  public snapshot(): AgentMemoryState {
    return {
      currentUrl: this.state.currentUrl,
      browserStatus: this.state.browserStatus,
      lastScreenshotPath: this.state.lastScreenshotPath,
      detectedFormFields: { ...this.state.detectedFormFields },
      completedActions: [...this.state.completedActions],
      failedActions: [...this.state.failedActions],
      finalTaskStatus: this.state.finalTaskStatus,
    };
  }
}
