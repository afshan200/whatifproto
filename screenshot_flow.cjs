const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  const tempDir = path.join(process.env.HOME, '.gemini/antigravity-ide/brain/5e69b973-8033-4299-846f-e75a69759c33/.tempmediaStorage');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  await page.goto('http://localhost:5173');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(tempDir, 'step1_empty.png') });
  
  // 1. Click What-If Analysis
  await page.click('button:has-text("What-If Analysis")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(tempDir, 'step2_whatif_empty.png') });

  // 2. Click Add Forecast Setup
  await page.click('button:has-text("+ Add Forecast Setup")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(tempDir, 'step3_forecast_modal_empty.png') });

  // 3. Click Add Forecast Series
  await page.click('button:has-text("+ Add Forecast Series")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(tempDir, 'step4_forecast_modal_added.png') });
  
  // 4. Click Apply
  await page.click('button:has-text("Apply")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(tempDir, 'step5_applied_whatif.png') });

  // 5. Expand Scenario 1
  await page.click('button:has-text("Aggressive Expansion")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(tempDir, 'step6_scenario_expanded.png') });

  await browser.close();
  console.log("Screenshots captured successfully");
})();
