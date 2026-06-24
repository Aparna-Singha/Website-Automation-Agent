import { mkdirSync } from "node:fs";
import path from "node:path";
import { Page } from "playwright";

import { Logger } from "../utils/logger";

function slugify(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function takeScreenshot(
  page: Page,
  screenshotDirectory: string,
  label: string,
  logger: Logger,
): Promise<string> {
  mkdirSync(screenshotDirectory, { recursive: true });

  const fileName = `${slugify(label)}.png`;
  const filePath = path.join(screenshotDirectory, fileName);

  try {
    await page.screenshot({
      path: filePath,
      fullPage: true,
      animations: "disabled",
      caret: "hide",
    });
  } catch (error) {
    logger.warn("Full-page screenshot failed; retrying with viewport screenshot.", {
      label,
      filePath,
      error,
    });

    await page.waitForTimeout(250);
    await page.screenshot({
      path: filePath,
      fullPage: false,
      animations: "disabled",
      caret: "hide",
    });
  }

  logger.info("Screenshot captured.", {
    label,
    filePath,
  });

  return filePath;
}
