Because Meta deprecated the official Facebook Groups API, you cannot use standard Graph API endpoints to publish posts to groups you have joined. The only reliable programmatic method is browser automation using a tool like Playwright or Puppeteer with a persistent browser session.
Below is a Node.js script using Playwright that opens your logged-in Chrome/Chromium profile, visits each joined group URL, and publishes your message with randomized delays to mimic human behavior.

Setup Instructions

1. Initialize a project and install Playwright:bash
mkdir fb-group-poster && cd fb-group-poster
npm init -y
npm install playwright
Gunakan kode dengan hati-hati.
2. Log in once manually:
The script saves your session cookies in a local ./fb-profile folder. Run the script once, log into Facebook manually in the browser window that opens, and subsequent runs will stay logged in.

Node.js Script (post-groups.js)

javascript
const { chromium } = require('playwright');
const path = require('path');

// 1. Add the URLs of the Facebook Groups you have joined
const GROUP_URLS = [
  'https://www.facebook.com/groups/1492453220970136',
  'https://www.facebook.com/groups/1110075402416570',
  'https://www.facebook.com/groups/1739430256319201',
  'https://www.facebook.com/groups/705037453004035',
  'https://www.facebook.com/groups/infopropertisurabayasidoarjogresik',
  'https://www.facebook.com/groups/1132570033503347',
  'https://www.facebook.com/groups/BaBeBa',
  'https://www.facebook.com/groups/1259198684143159',
  'https://www.facebook.com/groups/403621622845871',
  'https://www.facebook.com/groups/316146565255832',
  'https://www.facebook.com/groups/2015804031767976',
  'https://www.facebook.com/groups/1702582316782687',
];

// 2. Define your post content (use spintax or variations to avoid spam filters)
const POST_MESSAGES = [
  "Hello everyone! Sharing a quick update with the community.",
  "Hi group! Hope everyone is having a great week. Here is a quick update."
];

// Helper function for random human-like delays
const randomDelay = (minMs, maxMs) => 
  new Promise(resolve => setTimeout(resolve, Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs));

(async () => {
  // Persistent context keeps your Facebook login session saved locally
  const userDataDir = path.join(__dirname, 'fb-profile');
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false, // Must be false so Facebook doesn't immediately flag headless browsers
    viewport: { width: 1280, height: 800 },
    args: ['--disable-notifications']
  });

  const page = await context.newPage();

  // Check if logged in
  await page.goto('https://www.facebook.com', { waitUntil: 'networkidle' });
  if (await page.locator('input[name="email"]').isVisible()) {
    console.log('Please log in to Facebook manually in the browser window...');
    await page.waitForURL('https://www.facebook.com/', { timeout: 120000 });
    console.log('Login detected! Proceeding...');
  }

  for (const groupUrl of GROUP_URLS) {
    try {
      console.log(`Navigating to: ${groupUrl}`);
      await page.goto(groupUrl, { waitUntil: 'domcontentloaded' });
      await randomDelay(4000, 7000);

      // Click the "Write something..." composer trigger
      const composerTrigger = page.locator('div[role="button"] >> text="Write something..."').first();
      await composerTrigger.waitFor({ state: 'visible', timeout: 10000 });
      await composerTrigger.click();
      await randomDelay(2000, 4000);

      // Pick a random message variation and type it naturally
      const message = POST_MESSAGES[Math.floor(Math.random() * POST_MESSAGES.length)];
      const textbox = page.locator('div[role="dialog"] div[role="textbox"]').first();
      await textbox.waitFor({ state: 'visible', timeout: 10000 });
      await textbox.pressSequentially(message, { delay: 50 }); // Types 50ms per character
      await randomDelay(2000, 4000);

      // Click the "Post" button
      const postButton = page.locator('div[role="dialog"] div[aria-label="Post"][role="button"]').first();
      await postButton.click();
      console.log(`Successfully posted to ${groupUrl}`);

      // Wait 30 to 60 seconds before moving to the next group
      const cooldown = Math.floor(Math.random() * 30000) + 30000;
      console.log(`Waiting ${Math.round(cooldown / 1000)}s before next group...`);
      await randomDelay(cooldown, cooldown + 2000);

    } catch (error) {
      console.error(`Failed to post to ${groupUrl}:`, error.message);
    }
  }

  console.log('Finished processing all groups.');
  await context.close();
})();
Gunakan kode dengan hati-hati.

Important Considerations & Safety Limits

• Interface Language Selectors. The script looks for English UI labels ("Write something..." and aria-label="Post"). If your Facebook account is set to Indonesian, change "Write something..." to "Tulis sesuatu..." and aria-label="Post" to aria-label="Posting".
• Account Restriction Risks. Facebook aggressively monitors automated group posting. Keep daily volume low (under 10–15 groups per session), use varied text across posts, and keep the 30–60 second cooldown between submissions to avoid temporary posting blocks or account checkpoints.
• No-Code Browser Extensions. If you prefer not to maintain a local script when Facebook updates its DOM structure, browser extensions like Group Posting Pro run directly inside your active browser session with built-in spintax and delay controls.
If you'd like to customize this script further, let me know:
• Whether you need image or link attachment support added to the script
• If you prefer a Python (Playwright/Selenium) version instead of Node.js
• How you want to automatically scrape your joined group URLs first
I can update the code to include those features.
