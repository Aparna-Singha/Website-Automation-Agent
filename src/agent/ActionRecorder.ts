import { type AgentAction, type ExecutionReport } from "./types";

export class ActionRecorder {
  private readonly actions: AgentAction[] = [];

  constructor(
    private readonly onRecord?: (action: AgentAction) => void,
  ) {}

  public async record<T>(
    actionName: string,
    inputParameters: Record<string, unknown>,
    operation: () => Promise<T>,
    options: {
      getScreenshotPath?: (result: T) => string | undefined;
    } = {},
  ): Promise<T> {
    const startedAt = Date.now();
    const timestamp = new Date().toISOString();

    try {
      const result = await operation();
      const action: AgentAction = {
        actionName,
        inputParameters,
        status: "succeeded",
        timestamp,
        durationMs: Date.now() - startedAt,
        screenshotPath: options.getScreenshotPath?.(result),
      };

      this.store(action);
      return result;
    } catch (error) {
      const action: AgentAction = {
        actionName,
        inputParameters,
        status: "failed",
        timestamp,
        durationMs: Date.now() - startedAt,
        errorMessage: error instanceof Error ? error.message : String(error),
      };

      this.store(action);
      throw error;
    }
  }

  public recordSkipped(
    actionName: string,
    inputParameters: Record<string, unknown>,
    reason: string,
  ): void {
    this.store({
      actionName,
      inputParameters,
      status: "skipped",
      timestamp: new Date().toISOString(),
      durationMs: 0,
      errorMessage: reason,
    });
  }

  public getActions(): AgentAction[] {
    return [...this.actions];
  }

  public getExecutionReport(): ExecutionReport {
    const totalActions = this.actions.length;
    const successfulActions = this.actions.filter(
      (action) => action.status === "succeeded",
    ).length;
    const failedActions = this.actions.filter(
      (action) => action.status === "failed",
    ).length;
    const skippedActions = this.actions.filter(
      (action) => action.status === "skipped",
    ).length;
    const totalDurationMs = this.actions.reduce(
      (sum, action) => sum + action.durationMs,
      0,
    );

    return {
      totalActions,
      successfulActions,
      failedActions,
      skippedActions,
      totalDurationMs,
      actions: this.getActions(),
    };
  }

  private store(action: AgentAction): void {
    this.actions.push(action);
    this.onRecord?.(action);
  }
}
