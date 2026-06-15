const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  page.on('console', msg => console.log(`[Browser Console] ${msg.type()}: ${msg.text()}`));
  page.on('pageerror', error => console.log(`[Browser PageError] ${error.message}`));
  page.on('requestfailed', request => console.log(`[Browser RequestFailed] ${request.url()}: ${request.failure().errorText}`));

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  await browser.close();
})();
