import type { Page } from '@playwright/test';

/** The ticket sheet keeps the SMS box and the rarely used options folded (design/notes.md, Bản 10). Tests that paste an SMS
 *  or set Vé Bao, multi-draw, group buy or notes reach those controls as before: this opens both folds as soon as the sheet shows. */
export async function autoExpandTicketSheet(page: Page) {
  const sheet = 'dialog.ticket-sheet[open]';
  await page.addLocatorHandler(
    page.locator(`${sheet} .ticket-sheet__more:not([open]) > summary`),
    async (summary) => {
      await summary.click();
    },
  );
  await page.addLocatorHandler(
    page.locator(`${sheet} .ticket-sheet__scan button[aria-expanded="false"]`),
    async (toggle) => {
      await toggle.click();
    },
  );
}
