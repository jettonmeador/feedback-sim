// Renders tools/share-card.html to assets/share.png (1200x630) for Open Graph previews.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'share-card.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.locator('.card').screenshot({ path: path.join(__dirname, '..', 'assets', 'share.png') });
  await browser.close();
  console.log('Wrote assets/share.png');
})();
