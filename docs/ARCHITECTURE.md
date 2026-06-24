# Website Automation Agent Architecture

## Overview

This project is structured as an assignment-focused browser automation agent, not a single linear Playwright script. The architecture separates planning, execution, tool usage, detection, verification, memory, and reporting so the behavior is easier to explain, test, and extend.

## Mermaid Flowchart

```mermaid
flowchart TD
    A[CLI Flags + .env Config] --> B[Index Entrypoint]
    B --> C[Planner]
    C --> D[AutomationAgent]
    D --> E[AgentMemory]
    D --> F[ActionRecorder]
    D --> G[open_browser]
    D --> H[navigate_to_url]
    D --> I[wait_for_form_fields]
    D --> J[take_screenshot]
    D --> K[detect_form_fields]
    K --> L[ElementDetector]
    L --> L1[getByLabel]
    L --> L2[getByRole]
    L --> L3[getByPlaceholder]
    L --> L4[CSS Selector]
    L --> L5[XPath]
    L --> L6[Nearby Text Proximity]
    L --> L7[Coordinate Fallback]
    K --> M[scroll and retry]
    D --> N[fill_field]
    D --> O[TaskVerifier]
    O --> P[retry once if values mismatch]
    D --> Q{Submit mode?}
    Q -->|Yes| R[submit_form]
    R --> S[verify toast or submitted result]
    D --> T[AgentRunResult]
    T --> U[Console Table + Log File + Screenshots]
```

## Agent Workflow

The runtime flow is:

1. `src/index.ts` loads environment variables and CLI overrides, creates a run-scoped config, and starts the task.
2. `src/agent/Planner.ts` creates an ordered plan for the assignment workflow.
3. `src/agent/AutomationAgent.ts` executes the plan step by step.
4. `src/tools/*` provides the reusable low-level browser tools.
5. `src/agent/ElementDetector.ts` locates the fields using ranked detection strategies.
6. `src/agent/TaskVerifier.ts` verifies that the typed values match expectations.
7. `src/agent/ActionRecorder.ts` records every tool call.
8. `src/agent/AgentMemory.ts` stores the current agent state.
9. The agent returns a structured `AgentRunResult` and prints a final summary.

## Agent -> Planner -> Tools -> ElementDetector -> Verifier Flow

### Agent

`AutomationAgent` is the central coordinator. It:

- opens and closes the browser session
- executes the plan
- tracks agent state
- records decisions
- applies recovery logic
- builds the final result

### Planner

`Planner` defines the assignment sequence:

1. open browser
2. capture browser-opened screenshot
3. navigate to the target URL
4. try exact form selectors first, then broad page readiness if needed
5. capture page-loaded screenshot
6. detect fields
7. capture form-detected screenshot
8. fill the first field
9. fill the description field
10. capture fields-filled screenshot
11. verify filled values
12. capture verification-success screenshot
13. optionally submit and verify the result

This keeps the project deterministic and easy to explain in viva.

### Tools Layer

The assignment-required tools are implemented as reusable functions and exposed through the agent:

- `open_browser`
- `navigate_to_url`
- `take_screenshot`
- `click_on_screen(x, y)`
- `send_keys`
- `scroll`
- `double_click`

These tools live in:

- `src/tools/browserTools.ts`
- `src/tools/screenshotTool.ts`
- `src/tools/mouseTool.ts`
- `src/tools/keyboardTool.ts`
- `src/tools/scrollTool.ts`

### ElementDetector

`ElementDetector` is responsible for intelligent field discovery. It tries the strongest selectors first and degrades gracefully when needed.

### Verifier

`TaskVerifier` checks the final field values after typing. If verification fails, the agent retries once by reapplying the expected values before marking the step as failed.

## Element Detection Strategy

The detector uses this order:

1. Accessible label
   `getByLabel("Name")`, `getByLabel("Bug Title")`, `getByLabel("Title")`, `getByLabel("Description")`
2. Accessible role
   `getByRole("textbox", { name })`
3. Placeholder
   Exact placeholder values such as `Login button not working on mobile`
4. CSS selector
   `input[name="title"]`, `#form-rhf-demo-title`, `textarea[name="description"]`, `#form-rhf-demo-description`
5. XPath
   Label-to-control traversal when direct selectors are unavailable
6. Nearby text / proximity scan
   Scores visible inputs and textareas using labels, placeholders, ids, names, and surrounding text
7. Coordinate fallback
   Uses the field center as the last resort for interaction

## Multi-Strategy Detection Confidence

| Strategy | Confidence Level | Example |
|---|---|---|
| Accessible label | High | `getByLabel("Bug Title")` |
| Accessible role | High | `getByRole("textbox", { name: /Description/i })` |
| Placeholder | High | `getByPlaceholder("Login button not working on mobile")` |
| CSS selector | Medium | `input[name="title"]` |
| XPath | Medium | label-following XPath |
| Nearby text / proximity | Fallback | inferred from nearby label text |
| Coordinate fallback | Last resort | bounding-box center click |

Each successful match stores:

- strategy
- descriptor
- confidence level
- confidence score
- human-readable decision reason

## Scrolling And Recovery Logic

The agent does not assume the fields are immediately visible.

1. It attempts field detection at the current viewport.
2. If fields are still missing, it scrolls down by a configured number of pixels.
3. After each scroll, it retries detection.
4. It stops as soon as both required fields are found.

Additional recovery behavior:

- if a field is not visible, scroll it into view
- if a click fails, retry using the element center coordinates
- if `send_keys` fails, clear the field and retry
- if one selector strategy fails, continue to the next strategy

## Wait Logic

The browser flow uses layered waits:

- `page.goto(..., waitUntil: "domcontentloaded")`
- `page.waitForLoadState("networkidle")`
- try visible form selectors first, then fall back to broad page readiness without failing early
- wait for visible candidate locators before using them
- configurable timeouts through `.env`

This reduces flaky interactions and makes the demo more reliable.

## Agent Memory And Action Recording

### AgentMemory

The memory system stores:

- current URL
- browser status
- last screenshot path
- detected form fields
- completed actions
- failed actions
- final task status

### ActionRecorder

Every tool call records:

- action name
- input parameters
- status
- timestamp
- duration
- screenshot path when available
- error message when failed

This makes the run explainable and viva-ready.

## Verification

After typing:

1. the first field value is checked
2. the description value is checked
3. if either value mismatches, the agent retries once
4. the final verification result is stored in `AgentRunResult`

The final task status becomes:

- `SUCCESS` when critical steps pass and there are no non-critical failures
- `PARTIAL_SUCCESS` when form filling and verification succeed but a non-critical step fails
- `FAILED` when the core task cannot be completed

## Error Handling

Custom error types live in `src/utils/errors.ts`:

- `BrowserLaunchError`
- `NavigationError`
- `TimeoutAutomationError`
- `ElementNotFoundError`
- `FieldInteractionError`
- `SubmissionVerificationError`

The agent logs failures, preserves structured context, creates a partial run result when possible, and still closes the browser cleanly.

## Why This Is Better Than A Hardcoded Script

A hardcoded script would rely on a single selector path and fail as soon as the label or DOM changes. This project is stronger because it:

- separates planning from execution
- uses reusable browser tools
- supports both `Name` and the real live label `Bug Title`
- falls back through multiple detection strategies
- recovers with scrolling and coordinate interaction
- verifies that typing actually succeeded
- records what it did and why

That is what makes it an agent-like system rather than only a script.

## Why Playwright Was Chosen

Playwright is a strong fit because it provides:

- reliable Chromium automation
- accessible locators like `getByLabel`, `getByRole`, and `getByPlaceholder`
- built-in waiting and timeouts
- good screenshot support
- strong TypeScript ergonomics
- a built-in test runner

For this assignment, Playwright gives both implementation quality and explainability.
