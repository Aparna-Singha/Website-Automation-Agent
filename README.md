# Website Automation Agent

## Project Overview

`Website-Automation-Agent` is a modular TypeScript + Playwright browser automation agent built for the shadcn React Hook Form assignment. Instead of relying on one hardcoded selector path, it first tries strict selectors for speed, then falls back to broader page readiness and intelligent multi-strategy field detection. It also records every tool call, verifies the typed values, and produces a structured execution report at the end.

## Assignment Objective

The target automation flow is:

1. Open a browser
2. Navigate to `https://ui.shadcn.com/docs/forms/react-hook-form`
3. Identify the required form fields
4. Fill the first field, supporting `Name`, `Bug Title`, or `Title`
5. Fill the `Description` field
6. Demonstrate intelligent element detection and browser interaction

The live target page currently uses `Bug Title` and `Description`, and the agent explicitly supports both the assignment wording and the real DOM structure.

## Features

- Modular agent architecture with planner, agent, tools, detector, verifier, memory, and recorder layers
- Playwright-based browser automation with reusable assignment tools
- Fast exact-selector readiness with broad fallback-based page readiness
- Semantic-first field detection with fallback strategies and confidence scoring
- Progressive scroll-and-retry behavior until the fields are found
- Agent memory/state tracking across the run
- Action recording for every tool call
- Dry-run mode for safe detection-only demos
- Optional submit mode with result verification
- Before/after screenshots saved to a run-specific folder
- Structured console summary, persistent logs, and Playwright tests

## Assignment Mapping

| Assignment Requirement | Where It Is Implemented |
|---|---|
| Browser automation agent | `src/agent/AutomationAgent.ts` |
| Uses Playwright | `src/tools/browserTools.ts`, `src/tools/*`, `package.json` |
| Opens browser | `open_browser()` in `src/agent/AutomationAgent.ts` using `src/tools/browserTools.ts` |
| Navigates to target URL | `navigate_to_url()` and `src/tasks/fillShadcnForm.ts` |
| Identifies form fields | `src/agent/ElementDetector.ts` |
| Fills first field with support for `Name` / `Bug Title` / `Title` | `src/tasks/fillShadcnForm.ts` + `src/agent/ElementDetector.ts` + `fillField()` |
| Fills `Description` | `src/tasks/fillShadcnForm.ts` + `fillField()` |
| Required tools: `open_browser`, `navigate_to_url`, `take_screenshot`, `click_on_screen(x, y)`, `send_keys`, `scroll`, `double_click` | Public agent methods plus `src/tools/browserTools.ts`, `screenshotTool.ts`, `mouseTool.ts`, `keyboardTool.ts`, `scrollTool.ts` |
| Intelligent element detection | `src/agent/ElementDetector.ts` |
| Error handling | `src/utils/errors.ts` + recovery logic in `src/agent/AutomationAgent.ts` |
| Logging | `src/utils/logger.ts` and run logs in `logs/` |
| Environment/config support | `src/config/config.ts` and `.env.example` |
| Complete README | `README.md` |
| Architecture document | `docs/ARCHITECTURE.md` |

## Architecture Summary

- `AutomationAgent` coordinates the run, manages state, and executes the plan.
- `Planner` defines the ordered workflow for the assignment task.
- `ElementDetector` finds fields using label, role, placeholder, CSS, XPath, nearby text, and coordinate fallback.
- `TaskVerifier` checks that the typed values actually landed in the fields.
- `ActionRecorder` records every tool call with timestamp, duration, status, and error details.
- `AgentMemory` stores the agent state such as current URL, browser status, detected fields, and final task status.

Detailed architecture notes are available in [ARCHITECTURE.md](docs/ARCHITECTURE.md). Viva notes are available in [VIVA_NOTES.md](docs/VIVA_NOTES.md).

## Why This Is An Intelligent Agent And Not Just A Script

This project is not a single fixed Playwright script. It has a planner, a reusable tools layer, an element detector with multiple ranked strategies, scrolling recovery, verification, memory, action recording, and a final reasoning report. The agent can adapt when the page says `Bug Title` instead of `Name`, explain how it found each element, and recover from weaker selector paths.

## Tech Stack

- TypeScript
- Playwright
- Node.js
- dotenv

## Setup

```bash
npm install
npx playwright install
```

Optional environment setup:

```bash
copy .env.example .env
```

The project automatically recreates `screenshots/` and `logs/` if they are missing.

## Run Commands

```bash
npm run dev
npm run start
npm run dry-run
npm run submit
npm run debug
npm run test
npm run install:browsers
```

### Command Meaning

| Command | Purpose |
|---|---|
| `npm run dev` | Headed viva/demo run |
| `npm run start` | Build and run the compiled project |
| `npm run dry-run` | Detect fields and log intended actions without typing |
| `npm run submit` | Fill the form and submit it |
| `npm run debug` | Headed run with submit mode and slow motion |
| `npm run test` | Run Playwright tests |
| `npm run install:browsers` | Install Playwright browsers |

## CLI Usage Examples

```bash
npm run dev -- --headless
npm run dev -- --headed --slow-mo=300
npm run dev -- --dry-run --headless
npm run dev -- --submit --headless
npm run start -- --submit
```

## Demo Flow

1. Start the agent with `npm run dev`
2. The agent opens Chromium and captures `01-browser-opened.png`
3. It navigates to the assignment URL and captures `02-page-loaded.png`
4. It first tries exact readiness selectors, then falls back to broad page readiness if needed, and only then begins intelligent detection
5. It detects the first field and description field, then captures `03-form-detected.png`
6. It fills the fields with the configured values and captures `04-fields-filled.png`
7. It verifies the final field values and captures `05-verification-success.png`
8. If submit mode is enabled, it clicks `Submit`, verifies the resulting success text, and captures `06-submitted.png`
9. It prints a final execution summary table and saves a run log

## Screenshots

Screenshots are saved to a timestamped run folder such as:

```text
screenshots/run-2026-06-25-20-15-30/
```

Expected files:

- `01-browser-opened.png`
- `02-page-loaded.png`
- `03-form-detected.png`
- `04-fields-filled.png`
- `05-verification-success.png`
- `06-submitted.png` when submit mode is used

## Demo Screenshots Section

For final submission or viva, show the screenshots in this order:

1. Browser opened
2. Target page loaded
3. Form fields detected
4. Fields filled
5. Verification success
6. Submitted result, if submit mode is demonstrated

## How The Agent Detects Elements

The detector tries stronger strategies first and only falls back when needed:

1. Accessible label
   Tries `getByLabel("Name")`, `getByLabel("Bug Title")`, `getByLabel("Title")`, and `getByLabel("Description")`
2. Accessible role
   Tries textbox roles by accessible name
3. Placeholder
   Tries placeholders like `Login button not working on mobile`
4. CSS selector
   Tries `input[name="title"]`, `#form-rhf-demo-title`, `textarea[name="description"]`, and `#form-rhf-demo-description`
5. XPath
   Walks from matching label text to the nearest input or textarea
6. Nearby text / proximity scan
   Scores visible inputs and textareas using labels, placeholders, ids, names, and container text
7. Coordinate / bounding-box fallback
   Uses the field center as a last resort when direct selector interaction is unreliable

Before the detector runs, the agent uses a resilient readiness step:

1. Try exact form selectors such as `#form-rhf-demo-title` and `textarea[name="description"]`
2. If those selectors are unavailable, log a warning instead of failing early
3. Fall back to broader page readiness by waiting for `body` and for page text such as `React Hook Form`, `Bug Report`, `Description`, or `Submit`
4. Continue into intelligent detection, where the actual pass/fail decision is made

### Detection Confidence

| Strategy | Confidence |
|---|---|
| Label match | High |
| Accessible role | High |
| Placeholder match | High |
| CSS selector | Medium |
| XPath | Medium |
| Nearby text / proximity | Fallback |
| Coordinate fallback | Last resort |

The decision log records messages such as:

- `First field detected using label strategy`
- `Description field detected using CSS selector strategy`
- `... after scrolling 1 step(s)`
- `... with fallback coordinate click available`

## Agent Memory And Execution Report

### Agent Memory

The agent stores:

- current URL
- browser status
- last screenshot path
- detected form fields
- completed actions
- failed actions
- final task status

### Action Recorder

Every tool call records:

- action name
- input parameters
- status
- timestamp
- duration
- screenshot path when available
- error message when failed

### Final Run Result

The final `AgentRunResult` includes:

- target URL
- browser-open status
- navigation status
- first-field detection status
- description detection status
- fill status
- verification status
- screenshot paths
- execution report
- memory snapshot
- total execution time
- final status

## Error Handling And Recovery

Custom errors cover:

- browser launch failure
- navigation failure
- timeout
- element not found
- field interaction failure
- submission verification failure

Recovery behavior includes:

- wait for DOM loaded and network idle
- try visible form selectors first, then fall back to broad page readiness without failing early
- progressive scrolling with retries
- fallback from semantic selectors to CSS, XPath, nearby text, and coordinates
- click recovery using field center coordinates
- send-keys recovery by clearing and retrying
- verification retry when typed values do not match

## Troubleshooting

| Problem | What To Check |
|---|---|
| Browser does not open | Run `npx playwright install` and retry |
| Fields are not detected | Confirm the target page is reachable and the DOM has not changed significantly |
| Screenshots are missing | Check the latest `screenshots/run-*` folder |
| Logs are missing | Check the latest `logs/agent-run-*.log` file |
| Submit verification fails | Run `npm run submit -- --headed --slow-mo=300` and inspect the page feedback |
| Build or tests fail | Run `npm install` again, then `npm run build` and `npm run test` |

## Folder Structure

```text
Website-Automation-Agent/
|-- docs/
|   |-- ARCHITECTURE.md
|   `-- VIVA_NOTES.md
|-- logs/
|-- screenshots/
|-- src/
|   |-- agent/
|   |   |-- ActionRecorder.ts
|   |   |-- AgentMemory.ts
|   |   |-- AutomationAgent.ts
|   |   |-- ElementDetector.ts
|   |   |-- Planner.ts
|   |   |-- TaskVerifier.ts
|   |   `-- types.ts
|   |-- config/
|   |   `-- config.ts
|   |-- tasks/
|   |   `-- fillShadcnForm.ts
|   |-- tools/
|   |   |-- browserTools.ts
|   |   |-- keyboardTool.ts
|   |   |-- mouseTool.ts
|   |   |-- screenshotTool.ts
|   |   `-- scrollTool.ts
|   |-- utils/
|   |   |-- errors.ts
|   |   `-- logger.ts
|   `-- index.ts
|-- tests/
|   `-- agent.spec.ts
|-- .env.example
|-- package.json
|-- playwright.config.ts
|-- README.md
`-- tsconfig.json
```

## Viva Explanation

- The assignment asks for a browser automation agent, and this project satisfies that with an agent that plans, detects, acts, verifies, and reports.
- It is assignment-focused because it explicitly supports both `Name` and the real live field label `Bug Title`.
- It is stronger than a basic script because every important action is recorded and the detector can adapt even when the fast exact selector path is unavailable.
- The project is easy to explain live because the flow is deterministic, screenshots are captured at meaningful checkpoints, and the console prints a clear final summary.

## Limitations And Future Improvements

- The task logic is specialized for the shadcn form demo rather than arbitrary websites.
- The detector is heuristic-based, not vision-model-based.
- Submit verification relies on visible DOM feedback instead of deeper network assertions.
- The planner is deterministic rather than LLM-driven, which keeps the project explainable but narrower in scope.
- Future improvements could include multi-page tasks, richer replay artifacts, learned DOM ranking, and screenshot-based reasoning.

## Required Runnable Path

```bash
npm install
npx playwright install
npm run dev
```
