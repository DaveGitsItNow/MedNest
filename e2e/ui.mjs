// Drives the published web app in two separate browsers: a patient ("Tom",
// Los Angeles) and a caregiver ("Dave", New York). Fictional accounts only;
// both are deleted at the end.
import { chromium } from 'playwright';
import { SITE, OUT, log, result, save, zoned, clock, runTag, sleep } from './common.mjs';

// Fictional-patient labels for the scanning test (real medicine names, made-up people).
const RX_LABEL = `<div id="label" style="width:900px;padding:28px;font-family:Arial;border:3px solid #222;color:#111;background:#fff">
<div style="font-size:30px;font-weight:bold">SUNNYSIDE PHARMACY</div>
<div style="font-size:20px">1200 Bay St, Tampa FL 33602 · (813) 555-0142</div>
<div style="font-size:22px;margin-top:10px">RX# 6043921 &nbsp; DATE: 11/20/2026</div>
<div style="font-size:26px;margin-top:6px">JOHN SAMPLE</div>
<div style="font-size:34px;font-weight:bold;margin-top:10px">TAKE 1 TABLET BY MOUTH ONCE DAILY</div>
<div style="font-size:34px;font-weight:bold">IN THE MORNING</div>
<div style="font-size:30px;font-weight:bold;margin-top:12px">LISINOPRIL 10 MG TABLET</div>
<div style="font-size:22px;margin-top:6px">QTY: 30 &nbsp; REFILLS: 3 &nbsp; DR. A. PATEL</div></div>`;
const SUPPLEMENT_LABEL = `<div id="label" style="width:700px;padding:30px;font-family:Georgia,serif;text-align:center;color:#1a1a1a;border:2px solid #b8860b;background:#fff">
<div style="font-size:24px;letter-spacing:3px">NATURE'S HARVEST</div>
<div style="font-size:64px;font-weight:bold;margin:10px 0">Vitamin D3</div>
<div style="font-size:30px">25 mcg (1,000 IU)</div>
<div style="font-size:24px;margin-top:8px">Supports bone &amp; immune health*</div>
<div style="font-size:26px;margin-top:12px;font-weight:bold">90 Softgels</div>
<div style="font-size:20px;margin-top:14px;text-align:left">Suggested use: Take 1 softgel daily with a meal.</div></div>`;


const tag = runTag();
const PASSWORD = `Test-${tag}-pw!`;
const tom = { name: 'Tom', email: `tom.e2e.${tag}@example.com`, tz: 'America/Los_Angeles' };
const dave = { name: 'Dave', email: `dave.e2e.${tag}@example.com`, tz: 'America/New_York' };
const tess = { name: 'Tess', email: `tess.e2e.${tag}@example.com`, tz: 'America/Chicago' };
let tessCreated = false;
let tessDeleted = false;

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
let C = null; // the study tester, opened later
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
  await page.getByRole('switch', { name: /agree to how MedNest uses/ }).click();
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
    await B.getByRole('switch', { name: /agree to how MedNest uses/ }).click();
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
    await A.getByRole('button', { name: /I took my .* medicines/ }).waitFor();
    await snap(A, 'patient-today-next-dose');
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
    // Practice medicines get a clearly stamped simulated check; the real-looking one added by Dave is listed as not checked.
    await A.getByText(/SIMULATED EXAMPLE/).filter({ visible: true }).first().waitFor();
    await A.getByText(/Placebrin \+ Testamol · Moderate \(simulated\)/).filter({ visible: true }).first().waitFor();
    await A.getByText(/Not checked: Nestamol/).filter({ visible: true }).first().waitFor();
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

  for (const [file, label, expect] of [
    ['rx', RX_LABEL, { name: 'Lisinopril', strength: '10 mg', units: '1' }],
    ['supplement', SUPPLEMENT_LABEL, { name: 'Vitamin D3', strength: '25 mcg (1,000 IU)', units: '1' }],
  ]) {
    await step(`Scan a ${file} label on the device; check it; nothing saved`, async () => {
      // Render a fictional label and photograph it, as a phone would.
      const shot = await A.context().newPage();
      await shot.setViewportSize({ width: 1100, height: 900 });
      await shot.setContent(label);
      const png = await shot.locator('#label').screenshot();
      await shot.close();
      await A.getByRole('tab', { name: 'Medicines' }).click();
      await A.getByRole('button', { name: 'Scan a label' }).click();
      const t0 = Date.now();
      await A.locator('[data-testid="scan-library"]').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: png });
      const nameField = A.getByLabel('Medicine name').filter({ visible: true });
      await nameField.waitFor({ timeout: 90000 });
      const got = {
        name: await nameField.inputValue(),
        strength: await A.getByLabel('Strength (optional)').filter({ visible: true }).inputValue(),
        units: await A.getByLabel('How many at each dose', { exact: true }).filter({ visible: true }).inputValue(),
      };
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (got.name !== expect.name || got.strength !== expect.strength || got.units !== expect.units) {
        throw new Error(`read ${JSON.stringify(got)}, expected ${JSON.stringify(expect)}`);
      }
      await A.getByText(/Read from the label/).filter({ visible: true }).first().waitFor();
      await snap(A, `scan-${file}-review`);
      // Review before saving: saving is refused until the person ticks that they checked the label.
      await A.getByRole('button', { name: /^Add to .*medicines$/ }).click();
      await A.getByText(/Please check the details against your label/).filter({ visible: true }).first().waitFor();
      await A.getByRole('checkbox', { name: /I checked the name/ }).filter({ visible: true }).waitFor();
      await A.getByRole('button', { name: /Just testing the scan/ }).click();
      await A.getByText('Thanks, nothing was saved').filter({ visible: true }).first().waitFor();
      await A.getByRole('button', { name: 'Back to medicines' }).click();
      return `read "${got.name}", "${got.strength}", ${got.units} per dose in ${secs}s (includes first-time download)`;
    });
  }

  // Study mode: only someone who opens the study link sees it. Anonymous
  // answers carry an E2E code, which the results report leaves out.
  C = await mk(tess);
  const studyCode = `E2E-${tag}`.toUpperCase().slice(0, 20);
  await step('Named address: /Beta_v01.23 opens the study start page and keeps the code', async () => {
    await C.goto(`${SITE}/Beta_v01.23?p=${studyCode}`);
    await C.getByText(`Your study code: ${studyCode}`).waitFor();
    if (!C.url().includes(`/start?p=${studyCode}`)) throw new Error(`ended on ${C.url()}, not the start page with the code`);
    await C.goto(`${SITE}/beta_v01.23?c=E2E`);
    await C.getByText('Medication Management Made Simple').waitFor();
    if (!C.url().includes('/start?c=E2E')) throw new Error(`lowercase name ended on ${C.url()}`);
  });
  await step('Study link: the grouping question is needed, then answers are sent anonymously', async () => {
    await C.goto(`${SITE}/start?p=${studyCode}`);
    await C.getByText('Medication Management Made Simple').waitFor();
    await C.getByText(`Your study code: ${studyCode}`).waitFor();
    await snap(C, 'study-start');
    // The About box under the logo opens the About page, and Back returns to the start page.
    await C.getByRole('link', { name: 'About MedNest' }).filter({ visible: true }).click();
    await C.getByText('Why MedNest?').filter({ visible: true }).first().waitFor();
    await C.getByRole('link', { name: /Back/ }).filter({ visible: true }).first().click();
    await C.getByText(`Your study code: ${studyCode}`).waitFor();
    // The first step on the page is a link to the questions; Back returns to the page.
    await C.getByRole('link', { name: /Answer 1 minute of questions/ }).filter({ visible: true }).click();
    await C.getByRole('button', { name: 'Send answers' }).filter({ visible: true }).waitFor();
    await C.goBack();
    await C.getByText(`Your study code: ${studyCode}`).waitFor();
    await C.getByRole('button', { name: 'Start: 1-minute questions' }).click();
    await C.getByRole('button', { name: 'Send answers' }).filter({ visible: true }).click();
    await C.getByText(/Please answer .Which describes you/).filter({ visible: true }).first().waitFor();
    await C.getByRole('radio', { name: 'I take medicines' }).filter({ visible: true }).click();
    await C.getByRole('radio', { name: '65–74' }).filter({ visible: true }).click();
    await C.getByRole('radio', { name: 'iPhone' }).filter({ visible: true }).click();
    await snap(C, 'study-before-survey');
    await C.getByRole('button', { name: 'Send answers' }).filter({ visible: true }).click();
    await C.getByText('Thank you. Your answers were sent anonymously.').filter({ visible: true }).first().waitFor();
    await C.getByRole('button', { name: 'Continue to MedNest' }).filter({ visible: true }).click();
    await C.waitForURL(/welcome/);
  });

  await step('Study testers can send feedback from any screen', async () => {
    await C.getByRole('button', { name: 'Send feedback about this screen' }).filter({ visible: true }).click();
    await C.getByText('About the welcome screen').filter({ visible: true }).first().waitFor();
    await C.getByRole('radio', { name: 'An idea' }).filter({ visible: true }).click();
    await C.getByLabel('What happened, or what would help?').filter({ visible: true }).fill('Automated test note');
    await C.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).click();
    await C.getByText('Thank you. That really helps.').filter({ visible: true }).first().waitFor();
  });

  await step('Study tester signs up and gets the study task card', async () => {
    await signUp(C, tess, 'patient');
    tessCreated = true;
    await C.getByText(/Your tasks · 1 of 6 done/).filter({ visible: true }).first().waitFor();
    await C.getByRole('switch', { name: /testing on my own/ }).filter({ visible: true }).click();
    await C.getByText(/Your tasks · 1 of 5 done/).filter({ visible: true }).first().waitFor();
    await snap(C, 'study-tasks');
    return 'the before-survey is ticked on the quick path; testing on my own drops the family step';
  });

  await step('A study tester picks practice labels in the app: each is read in full, checked, and nothing is saved', async () => {
    // Keep the text the label reader saw, so a wrong reading can be explained from the log instead of guessed at.
    await C.addInitScript(() => {
      window.__ocrTexts = [];
      let T;
      Object.defineProperty(window, 'Tesseract', {
        configurable: true,
        get: () => T,
        set: (v) => {
          T = v;
          try {
            const make = v.createWorker;
            v.createWorker = async (...a) => {
              const w = await make.apply(v, a);
              const rec = w.recognize.bind(w);
              w.recognize = async (...b) => {
                const out = await rec(...b);
                window.__ocrTexts.push(out.data.text);
                return out;
              };
              return w;
            };
          } catch {}
        },
      });
    });
    const notes = [];
    const problems = [];
    for (const [button, expect] of [
      ['Testamol 20 mg', { name: 'Testamol', strength: '20 mg', units: '1', directions: /twice daily/i }],
      ['Mockavit D 25 mcg (1,000 IU)', { name: 'Mockavit D', strength: '25 mcg (1,000 IU)', units: '1', directions: /softgel/i }],
      ['Imaginesium 400 mg', { name: 'Imaginesium', strength: '400 mg', units: '2', directions: /2 capsules/i }],
    ]) {
      await C.goto(`${SITE}/scan`);
      await C.getByText('Pick a practice label').filter({ visible: true }).first().waitFor();
      if (!notes.length) await snap(C, 'study-scan-pick');
      const t0 = Date.now();
      await C.getByRole('button', { name: button }).filter({ visible: true }).click();
      const nameField = C.getByLabel('Medicine name').filter({ visible: true });
      await nameField.waitFor({ timeout: 90000 });
      const got = {
        name: await nameField.inputValue(),
        strength: await C.getByLabel('Strength (optional)').filter({ visible: true }).inputValue(),
        units: await C.getByLabel('How many at each dose', { exact: true }).filter({ visible: true }).inputValue(),
        directions: await C.getByLabel('Directions (optional)').filter({ visible: true }).inputValue(),
      };
      if (got.name !== expect.name || got.strength !== expect.strength || got.units !== expect.units || !expect.directions.test(got.directions)) {
        const seen = await C.evaluate(() => window.__ocrTexts ?? []).catch(() => []);
        problems.push(`${button}: read ${JSON.stringify(got)}; the reader saw ${JSON.stringify(seen)}`);
        continue;
      }
      await C.getByText(/Read from the label/).filter({ visible: true }).first().waitFor();
      if (!notes.length) await snap(C, 'study-scan-pick-review');
      await C.getByRole('button', { name: /Just testing the scan/ }).click();
      await C.getByText('Thanks, nothing was saved').filter({ visible: true }).first().waitFor();
      notes.push(`"${got.name}", "${got.strength}", ${got.units} per dose, "${got.directions}" in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    if (problems.length) throw new Error(problems.join(' || '));
    return `picked labels read in full: ${notes.join('; ')}`;
  });

  await step('A study tester’s family invite brings the invited person into the study', async () => {
    await C.goto(`${SITE}/today`); // the picked-label step ends on the scan result screen
    await C.getByRole('switch', { name: /testing on my own/ }).filter({ visible: true }).click(); // back to family mode
    await C.goto(`${SITE}/circle`);
    await C.getByRole('button', { name: 'Create and share an invite' }).filter({ visible: true }).click();
    const shown = (await C.getByText(/^[A-Z2-9]{8}$/).filter({ visible: true }).first().textContent()).trim();
    await C.getByText(/Invite link copied/).filter({ visible: true }).first().waitFor(); // the copy happens after the code appears
    const copied = await C.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    const link = (copied.match(/https?:\/\/\S+/) ?? [''])[0];
    if (!link.endsWith(`/start?c=E2E&code=${shown}`)) throw new Error(`invite link was not a study link for ${shown}: ${link || '(nothing copied)'}`);
    const D = await mk({ name: 'Invitee', tz: 'America/New_York' });
    try {
      await D.goto(link);
      await D.getByText('You were invited to a family circle.').filter({ visible: true }).first().waitFor();
      await D.getByText('Medication Management Made Simple').filter({ visible: true }).first().waitFor();
      await snap(D, 'study-invitee-start');
    } finally {
      await D.context().close();
    }
    return 'the invite opens the study start page with the code kept (E2E channel, so excluded from results)';
  });

  await step('A study tester can share the test with anyone (plain study link, same channel)', async () => {
    await C.goto(`${SITE}/today`);
    await C.getByRole('button', { name: 'Share this test with someone' }).filter({ visible: true }).first().click();
    await C.getByText(/Link copied/).filter({ visible: true }).first().waitFor();
    const copied = await C.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    const link = (copied.match(/https?:\/\/\S+/) ?? [''])[0];
    if (!link.endsWith('/start?c=E2E')) throw new Error(`share link was not the study link: ${link || '(nothing copied)'}`);
    return 'copies the study start link, keeping the E2E channel (excluded from results)';
  });

  await step('Finish: the tester can delete their account and everything in it', async () => {
    await C.goto(`${SITE}/study-end`);
    await C.getByText('What would you like to do now?').filter({ visible: true }).first().waitFor();
    await snap(C, 'study-end');
    await C.getByRole('button', { name: 'Delete my account', exact: true }).filter({ visible: true }).click();
    await C.getByRole('button', { name: 'Yes, delete my account and all my data' }).filter({ visible: true }).click();
    await C.getByText('Your account was deleted').filter({ visible: true }).first().waitFor();
    tessDeleted = true;
  });

  await step('Everyone else sees the regular app (no study screens)', async () => {
    await A.goto(`${SITE}/settings`);
    await A.getByRole('button', { name: 'Delete my account' }).filter({ visible: true }).first().waitFor();
    const n = await A.getByRole('button', { name: 'Send feedback about this screen' }).count();
    if (n) throw new Error('the feedback button showed for someone who did not open the study link');
    return 'no study tasks or feedback button for Tom';
  });
} catch {
  // failure already recorded
} finally {
  const left = [[A, 'Tom'], [B, 'Dave']];
  if (C && tessCreated && !tessDeleted) left.push([C, 'Tess']);
  for (const [page, who] of left) {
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
