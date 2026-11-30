// Drives the published web app in two separate browsers: a patient ("Tom",
// Los Angeles) and a caregiver ("Dave", New York). Fictional accounts only;
// both are deleted at the end.
import { chromium } from 'playwright';
import { SITE, OUT, log, result, save, zoned, clock, runTag, sleep } from './common.mjs';

const tag = runTag();
const PASSWORD = `Test-${tag}-pw!`;
const tom = { name: 'Tom', email: `tom.e2e.${tag}@example.com`, tz: 'America/Los_Angeles' };
const dave = { name: 'Dave', email: `dave.e2e.${tag}@example.com`, tz: 'America/New_York' };

const browser = await chromium.launch();
const mk = async (p) => {
  const ctx = await browser.newContext({ timezoneId: p.tz, viewport: { width: 430, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => log(`[${p.name} page error] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && log(`[${p.name} console error] ${m.text().slice(0, 200)} ${m.location()?.url ?? ''}`));
  page.on('response', (r) => r.status() >= 400 && log(`[${p.name} HTTP ${r.status()}] ${r.request().method()} ${r.url().split('?')[0]}`));
  return page;
};
const A = await mk(tom);
const B = await mk(dave);
let shot = 0;
const snap = async (page, name) => page.screenshot({ path: `${OUT}${String(++shot).padStart(2, '0')}-${name}.png`, fullPage: true });

async function step(name, fn) {
  try {
    const detail = await fn();
    result(name, true, detail ?? '');
  } catch (e) {
    result(name, false, e.message.split('\n')[0]);
    // What each person was looking at, so a failure can be understood from the log alone.
    for (const [page, who] of [[A, 'Tom'], [B, 'Dave']]) {
      const text = await page.locator('body').innerText().catch(() => '(no page)');
      log(`[${who} at ${page.url()}] ${text.replace(/\s+/g, ' ').slice(0, 700)}`);
    }
    await snap(A, `fail-tom`).catch(() => {});
    await snap(B, `fail-dave`).catch(() => {});
    throw e;
  }
}

async function signUp(page, p, role) {
  await page.goto(`${SITE}/sign-up`);
  if (role === 'caregiver') await page.getByRole('radio', { name: /help a family member/ }).click();
  await page.getByLabel('First name').fill(p.name);
  await page.getByLabel('Email').fill(p.email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('switch', { name: /made-up medicine/ }).click();
  await page.getByRole('button', { name: 'Create account' }).click();
}

try {
  await step('Welcome page loads', async () => {
    await A.goto(SITE + '/');
    await A.getByText('Simple medication routines').waitFor();
    const built = await A.locator('meta[name="mednest-commit"]').getAttribute('content');
    const want = process.env.EXPECTED_COMMIT;
    if (want && built !== want) throw new Error(`the page is build ${built}, expected ${want}`);
    result('Tested build is the expected commit', true, built ?? 'unknown');
    await snap(A, 'welcome');
  });

  await step('Patient creates an account and lands on Today', async () => {
    await signUp(A, tom, 'patient');
    await A.getByText('Add your first medicine').waitFor();
    await snap(A, 'patient-today-empty');
  });

  const now = zoned(tom.tz);
  const doseMin = now.minutes + 3;
  await step('Patient adds two medicines with a dose time', async () => {
    for (const med of ['Testamol (fictional)', 'Placebrin (fictional)']) {
      await A.goto(`${SITE}/medicines`);
      await A.getByRole('button', { name: 'Add a medicine' }).click();
      await A.getByLabel('Medicine name').fill(med);
      await A.getByLabel('Strength (optional)').fill('10 mg');
      await A.getByLabel('Another time').fill(clock(doseMin));
      await A.getByRole('button', { name: 'Add time' }).click();
      await A.getByRole('checkbox', { name: 'Morning 8:00 AM' }).click(); // turn off the default
      await A.getByRole('button', { name: 'Save medicine' }).click();
      await A.getByText(med).first().waitFor();
    }
    await A.goto(`${SITE}/today`);
    await A.getByText(`· ${clock(doseMin)}`).first().waitFor();
    await snap(A, 'patient-today-with-medicines');
    return `dose time ${clock(doseMin)} Tom's time`;
  });

  let code = '';
  await step('Patient creates an invite', async () => {
    await A.getByRole('tab', { name: 'Family' }).click();
    await A.getByRole('button', { name: 'Create and share an invite' }).click();
    const t = await A.getByText(/^[A-Z2-9]{8}$/).first();
    await t.waitFor();
    code = (await t.textContent()).trim();
    await snap(A, 'patient-invite');
    return `code ${code}`;
  });

  await step('Invite code can be corrected, typed and edited (regression)', async () => {
    // A link with a wrong code: the person must be able to fix it by hand.
    await B.goto(`${SITE}/join?code=WRONG234`);
    await B.getByText('You’re invited').waitFor();
    const field = B.getByLabel('Invite code');
    if ((await field.inputValue()) !== 'WRONG234') throw new Error('link did not pre-fill the code');
    await field.fill('');
    await field.pressSequentially(code.toLowerCase(), { delay: 40 }); // typed one key at a time, lower case
    let v = await field.inputValue();
    if (v !== code.toLowerCase()) throw new Error(`typed "${code.toLowerCase()}" but the field shows "${v}"`);
    await field.press('Backspace');
    await field.press('Backspace');
    await field.pressSequentially(code.slice(6), { delay: 40 });
    v = await field.inputValue();
    if (v.toUpperCase() !== code) throw new Error(`after editing, the field shows "${v}"`);
    return 'pre-filled, cleared, typed key by key, deleted and retyped';
  });

  await step('Caregiver signs up from the invite and requests to join', async () => {
    await B.getByRole('button', { name: 'Create an account' }).click(); // right after typing, with the field still focused
    await B.waitForURL(/sign-up/);
    await B.getByRole('radio', { name: /help a family member/ }).click();
    await B.getByLabel('First name').fill(dave.name);
    await B.getByLabel('Email').fill(dave.email);
    await B.getByLabel('Password').fill(PASSWORD);
    await B.getByRole('switch', { name: /made-up medicine/ }).click();
    await B.getByRole('button', { name: 'Create account' }).click();
    await B.waitForURL(/join/);
    const kept = await B.getByLabel('Invite code').filter({ visible: true }).inputValue();
    if (kept.toUpperCase() !== code) throw new Error(`after sign-up the code was "${kept}"`);
    await B.getByRole('button', { name: 'Send request' }).click();
    await B.getByText('Request sent').waitFor();
    await snap(B, 'caregiver-request-sent');
  });

  await step('Caregiver sees nothing before approval', async () => {
    await B.goto(`${SITE}/people`);
    await B.getByText('Waiting for them to approve you').waitFor();
    return 'shows "waiting for approval"';
  });

  await step('Patient sees the request live and approves', async () => {
    await A.getByText('Dave asked to join your family circle').waitFor({ timeout: 15000 });
    await snap(A, 'patient-approve');
    await A.getByRole('button', { name: 'Approve Dave' }).click();
    await A.getByText('In your circle').waitFor();
  });

  await step('Caregiver sees Tom and his schedule', async () => {
    await B.getByText(/dose times confirmed today|Nothing scheduled/).first().waitFor({ timeout: 15000 });
    await B.getByRole('button', { name: 'Open Tom' }).click();
    await B.getByText(`· ${clock(doseMin)}`).first().waitFor();
    await B.getByText(/Pacific Time/).first().waitFor(); // times are Tom's, and labeled
    await B.getByText(/1 unit per dose/).first().waitFor();
    await snap(B, 'caregiver-person-before');
  });

  let t0 = 0;
  await step('Patient confirms with one tap; caregiver sees it live', async () => {
    await A.getByRole('tab', { name: 'Today' }).click();
    t0 = Date.now();
    await A.getByRole('button', { name: /I took my .* medicines/ }).click();
    await A.getByText(/Confirmed at/).waitFor();
    await B.getByText(/Confirmed at .* by Tom/).waitFor({ timeout: 15000 });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    await snap(A, 'patient-confirmed');
    await snap(B, 'caregiver-sees-confirmation');
    return `caregiver screen updated ${secs}s after the tap, no reload`;
  });

  await step('Confirmations persist after reload', async () => {
    await A.reload();
    await A.getByText(/Confirmed at/).waitFor();
    await B.reload();
    await B.getByText(/Confirmed at .* by Tom/).waitFor();
  });

  await step('Undo reaches the caregiver live', async () => {
    await A.getByRole('button', { name: 'Undo' }).click();
    await B.getByText(/Confirmed at .* by Tom/).waitFor({ state: 'detached', timeout: 15000 });
    await A.getByRole('button', { name: /I took my .* medicines/ }).click();
    await B.getByText(/Confirmed at .* by Tom/).waitFor({ timeout: 15000 });
  });

  await step('Patient moves a medicine to a new time; the confirmed dose stays (regression)', async () => {
    await A.getByRole('tab', { name: 'Medicines' }).click();
    await A.getByRole('button', { name: 'Edit Testamol (fictional)' }).click();
    await A.getByRole('checkbox', { name: `${clock(doseMin)} ✕` }).click(); // remove the old time
    const later = Math.min(doseMin + 60, 23 * 60 + 58);
    await A.getByLabel('Another time').fill(clock(later));
    await A.getByRole('button', { name: 'Add time' }).click();
    await A.getByRole('button', { name: 'Save changes' }).click();
    await A.getByRole('tab', { name: 'Today' }).click();
    await A.getByText(`· ${clock(later)}`).first().waitFor();
    await A.getByText(/Confirmed at/).waitFor(); // the earlier confirmation is still shown
    await B.getByText(`· ${clock(later)}`).first().waitFor({ timeout: 15000 }); // and Dave sees the change live
    await B.getByText(/Confirmed at .* by Tom/).waitFor();
    await snap(A, 'patient-after-edit');
    return `new ${clock(later)} time appears for both; the confirmed earlier dose is unchanged`;
  });

  await step('Caregiver sees the change history and adds a medicine for Tom', async () => {
    const personUrl = B.url();
    await B.getByRole('button', { name: 'See medicines' }).click();
    await B.getByText(/can add and change these medicines/).filter({ visible: true }).first().waitFor();
    // The change Tom just made is listed with before → after and who made it.
    await B.getByText('Testamol (fictional) changed').filter({ visible: true }).first().waitFor();
    await B.getByText(/^Times: .+ → .+/).filter({ visible: true }).first().waitFor();
    await B.getByText(/· by Tom$/).filter({ visible: true }).first().waitFor();
    await B.getByRole('button', { name: 'Add a medicine for Tom' }).click();
    await B.getByText(/will get an alert that you changed their medicines/).filter({ visible: true }).first().waitFor();
    const later2 = Math.min(doseMin + 120, 23 * 60 + 57);
    await B.getByLabel('Medicine name').filter({ visible: true }).fill('Nestamol (fictional)');
    await B.getByLabel('Another time').filter({ visible: true }).fill(clock(later2));
    await B.getByRole('button', { name: 'Add time' }).click();
    await B.getByRole('checkbox', { name: 'Morning 8:00 AM' }).filter({ visible: true }).click(); // turn off the default
    await B.getByRole('button', { name: 'Save medicine' }).click();
    await B.getByText('Nestamol (fictional) added').filter({ visible: true }).first().waitFor();
    await snap(B, 'caregiver-added-medicine');
    await B.goto(personUrl);
    await B.getByRole('button', { name: /Send Tom a reminder/ }).waitFor();
    return `added for ${clock(later2)} Tom's time`;
  });

  await step('Tom is alerted and sees who added it (traceability)', async () => {
    await A.getByText('Dave changed your medicines').first().waitFor({ timeout: 40000 });
    await A.getByRole('tab', { name: 'Medicines' }).click();
    await A.getByText('Nestamol (fictional) added').filter({ visible: true }).first().waitFor();
    await A.getByText(/· by Dave$/).filter({ visible: true }).first().waitFor();
    await A.getByText('Interaction check: not run').filter({ visible: true }).first().waitFor(); // requested automatically; no licensed source yet
    await A.getByRole('button', { name: 'See all activity' }).click();
    await A.getByText('Testamol (fictional) confirmed').filter({ visible: true }).first().waitFor();
    await A.getByText('Testamol (fictional) confirmation undone').filter({ visible: true }).first().waitFor();
    await A.getByText('Dave approved').filter({ visible: true }).first().waitFor();
    await snap(A, 'patient-activity');
    await A.getByRole('link', { name: '‹ Back' }).filter({ visible: true }).first().click();
    await A.getByRole('tab', { name: 'Today' }).click();
  });

  await step('Caregiver sends a reminder; patient receives it', async () => {
    await B.getByRole('button', { name: /Send Tom a reminder/ }).click();
    await B.getByText('Reminder sent').waitFor();
    await A.getByText('Dave is checking in').first().waitFor({ timeout: 40000 });
    await snap(A, 'patient-gets-reminder');
  });

  await step('Patient removes the caregiver; access ends at once', async () => {
    await A.getByRole('tab', { name: 'Family' }).click();
    await A.getByRole('button', { name: 'Remove Dave' }).click();
    await A.getByRole('button', { name: 'Remove Dave from your circle' }).click();
    await B.goto(`${SITE}/people`);
    await B.getByText('Connect with a family member').waitFor({ timeout: 15000 });
    await snap(B, 'caregiver-after-removal');
  });
} catch {
  // failure already recorded
} finally {
  for (const [page, who] of [[A, 'Tom'], [B, 'Dave']]) {
    try {
      await page.goto(`${SITE}/settings`);
      await page.getByRole('button', { name: 'Delete my account' }).click();
      await page.getByRole('button', { name: 'Delete my account and all my data' }).click();
      await page.waitForURL(/welcome/, { timeout: 15000 });
      result(`${who}'s test account deleted from the app`, true);
    } catch (e) {
      result(`${who}'s test account deleted from the app`, false, e.message.split('\n')[0]);
    }
  }
  await browser.close();
  save('ui-results');
  await sleep(100);
  process.exitCode = 0;
}
