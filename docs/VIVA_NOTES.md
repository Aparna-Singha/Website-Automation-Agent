# Viva Notes

## What Problem This Project Solves

This project automates a real website form task in a reliable and explainable way. Instead of depending on one fragile selector, it first tries strict selectors for speed, then falls back to broader page readiness and multiple detection strategies to find and interact with the correct fields on the shadcn React Hook Form page.

## Why It Is Called An Agent

It is called an agent because it does more than execute a fixed script:

- it follows a plan
- it chooses between detection strategies
- it retries after scrolling
- it recovers when interaction fails
- it verifies the result of its own actions
- it stores memory and produces a structured report

## What Tools The Agent Has

The assignment-required tools are:

- `open_browser`
- `navigate_to_url`
- `take_screenshot`
- `click_on_screen(x, y)`
- `send_keys`
- `scroll`
- `double_click`

These are implemented as reusable tool modules in `src/tools/`.

## How The Agent Finds Fields Intelligently

Before intelligent field detection starts, the agent first tries strict readiness selectors for speed. If those are unavailable, it falls back to broader page readiness and still continues.

The detector then tries the strongest field-location strategies first:

1. accessible label
2. accessible role
3. placeholder
4. CSS selector
5. XPath
6. nearby text / proximity scan
7. coordinate fallback

If the exact readiness selectors are unavailable, the agent does not fail early. It waits for `body`, checks broad page text such as `React Hook Form`, `Bug Report`, `Description`, or `Submit`, and then continues into intelligent detection.

It also records confidence and a decision reason such as:

- first field detected using label strategy
- description field detected using CSS selector strategy
- detected after scrolling
- fallback coordinate click available

## How Error Handling Works

The project uses custom error classes for browser launch, navigation, timeouts, missing elements, interaction failures, and submission verification issues.

Recovery logic includes:

- waiting for DOM and network readiness
- scrolling and retrying detection
- retrying click with field-center coordinates
- retrying typing after clearing the field
- verifying typed values and retrying once if needed

## How To Demo It Live

Recommended demo sequence:

1. Run `npm run dev`
2. Explain that the browser opens in headed mode for viva
3. Show that the target URL is the exact assignment URL
4. Point out that the assignment says `Name`, but the live page currently uses `Bug Title`
5. Explain that the detector supports both
6. Show the screenshots in the latest `screenshots/run-*` folder
7. Run `npm run dry-run` to show reasoning without typing
8. Run `npm run submit` to show form submission and result verification

## Possible Viva Questions And Answers

### Why is this not just a Playwright script?

Because it has a planner, reusable tools, intelligent multi-strategy detection, recovery logic, verification, memory, and an execution report.

### Why did you use Playwright?

Because it provides reliable browser automation, semantic selectors, built-in waits, strong TypeScript support, screenshots, and a built-in test runner.

### How does the agent support both `Name` and `Bug Title`?

The task definition includes both as valid labels, and the detector tries them in semantic selectors before moving to fallback strategies.

### What makes the detector intelligent?

It does not rely on one selector. It uses strict selectors first for speed, but if they are unavailable it continues with semantic selectors, CSS, XPath, proximity scoring, scrolling retries, and coordinate-based fallback.

### What happens if typing fails?

The agent retries by refocusing the field, clearing the existing value, and sending keys again. It then verifies that the expected value is actually present.

### What does the memory system store?

It stores the current URL, browser status, last screenshot path, detected fields, completed actions, failed actions, and final task status.

### What is recorded in the execution report?

Every tool call is recorded with action name, input, status, timestamp, duration, screenshot path if present, and error message if the action fails.

### How do you prove the fields were filled correctly?

The `TaskVerifier` reads the field values after typing and compares them with the expected values. If they do not match, it retries once and verifies again.

### Why is this architecture better for assignment submission?

Because it is easy to explain, modular, resilient to small UI changes, and clearly maps each requirement to a dedicated implementation layer.
