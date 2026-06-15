const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log(`[Browser Console Error] ${msg.text()}`);
    } else {
      console.log(`[Browser Console] ${msg.text()}`);
    }
  });
  page.on('pageerror', err => {
    console.error(`[Browser PageError] ${err.stack}`);
  });

  await page.goto('http://localhost:5173');
  await page.waitForTimeout(1000);
  
  try {
      // Click the Analysis header or whatever opens the forecast modal
      // "Add Forecast Setup" button is in WhatIfPanel's empty state. 
      // How do they open the Forecast modal in the UI? 
      // By clicking the gear icon or something?
      // Wait, there is a "Add Forecast Setup" button in the WhatIfPanel empty state!
      
      // Let's click What-If Analysis to open side panel
      await page.click('button:has-text("What-If Analysis")');
      await page.waitForTimeout(500);

      // Click "+ Add Forecast Setup" inside WhatIfPanel
      await page.click('button:has-text("+ Add Forecast Setup")');
      await page.waitForTimeout(500);
      
      // Now the Forecast dialog is open.
      // Click the `+ Add Forecast Series` button inside the dialog
      await page.click('button:has-text("+ Add Forecast Series")');
      await page.waitForTimeout(500);

  } catch (e) {
      console.log("Error in flow:", e.message);
  }
  
  await browser.close();
})();
