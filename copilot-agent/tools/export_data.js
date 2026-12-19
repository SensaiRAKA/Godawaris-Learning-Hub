// Dumps the app's data (TOPICS, IQ, INCIDENTS, STAGES, SPINE) to JSON by loading
// index.html in headless Chromium, so it works for the single-file app and for
// the split js/data/*.js layout alike.
// Usage: node copilot-agent/tools/export_data.js [index.html] [out.json]
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const src = path.resolve(process.argv[2] || 'index.html');
  const out = path.resolve(process.argv[3] || 'copilot-agent/tools/data.json');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + src);
  const json = await page.evaluate(() => JSON.stringify({ STAGES, SPINE, TOPICS, IQ, INCIDENTS }));
  fs.writeFileSync(out, json);
  await browser.close();
  console.log('wrote ' + out);
})();
