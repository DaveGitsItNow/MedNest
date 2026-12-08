# MedNest testing round: tester guide

Thank you for helping test MedNest (version 1.23.0). Testing runs **from Friday, Dec 4 at 8 PM Pacific to Tuesday, Dec 8 at 1:23 AM Pacific**. It takes about 10 minutes for the quick path, more if you try the extras, at your own pace. You'll need your own phone, and ideally a family member on theirs (you can also test on your own).

**Start here:** [MedNest Beta_v01.23](https://davegitsitnow.github.io/MedNest/Beta_v01.23)

Plain address, if your app does not show links: https://davegitsitnow.github.io/MedNest/Beta_v01.23

If you were given a participant code, use your personal link instead, e.g. `https://davegitsitnow.github.io/MedNest/start?p=P07`.

The link asks 1 minute of questions (only the first is needed), then takes you into the app. A **MedNest study** card on your home screen lists a quick path (about 10 minutes, surveys included) and optional extras, and ticks them off as you go. On Sunday and Monday mornings you'll get an alert asking for a 3-minute survey; after it you choose to **keep using MedNest** or **delete your account**.

Your answers are anonymous: they carry a code from your phone, not your name. Please use the same phone for the whole study.

## Before you start

- **iPhone:** open the link in **Safari**, tap **Share → Add to Home Screen**, then open MedNest from the new icon. iPhones only allow notifications for apps opened this way.
- **Android or computer:** open the link in Chrome.
- **Practice medicines only.** The study uses made-up medicines, so nothing about your health is needed. On the scan screen, pick a practice label in the app, or print them and photograph one: https://davegitsitnow.github.io/MedNest/labels
- **Real medicines aren’t part of this test;** they’re the main focus of the next version. After each scan you choose **Add to my medicines** or **Just testing the scan**; with the second, nothing about the medicine is saved.
- MedNest doesn't give medical advice. Keep following your doctor's and pharmacist's directions. How your information is used: https://davegitsitnow.github.io/MedNest/privacy

## If you take medicines

1. Create an account (choose **I take medicines**).
2. **Medicines → Scan a label.** Pick a practice label (a prescription one, then a supplement), or photograph a printed one. Check every field (anything unclear is marked **Please check**), tick **I checked the name, how many at each dose, and the directions against my label**, and choose **Add** or **Just testing**. Try one to three medicines; that is plenty.
3. Add one medicine by typing it in, so we can compare the two.
4. Invite a family member by text, turn on alerts, and send yourself a test alert (Settings).
5. When your family member's request arrives, approve it with missed-dose alerts on.
6. Set a medicine a few minutes ahead. When the reminder comes, tap **I took my … medicines** on the big card at the top of Today.
7. Leave one dose unconfirmed past the alert time (Settings → 15 minutes), then confirm it late.
8. Open **Activity** from Today to see who did what.

Testing on your own? Turn on **I'm testing on my own** in the study card, and the family steps drop out.

## If you help a family member

1. Open the invite link they sent, create an account, and tap **Send request**.
2. Turn on alerts and send yourself a test alert (Settings).
3. Watch their doses update on your phone. When a missed-dose alert comes, open it and tap **Send … a reminder**.
4. Scan a label for them, add or change one of their medicines (they'll be alerted), and check **Activity** shows your name.

## Telling us what you think

Every screen has a **Send feedback about this screen** button at the bottom during the study. Use it for anything confusing, slow or wrong. Please mention whether alerts showed on your lock screen.

## Known limits

- Only every-day medicines at set times (no weekly or as-needed).
- **Interaction results are simulated** and only appear for the made-up practice medicines. Real medicines are never checked in this test.
- Supply numbers are estimates.
- Focus, Sleep or Do Not Disturb can hold back web notifications.

## For the study owner

- Results: GitHub → Actions → **Pilot survey results** → Run workflow. Automated test rows (codes starting `E2E`) are left out.
- The after-survey alert goes twice: at **10:00 AM Sunday, Dec 6 and again at 10:00 AM Monday, Dec 7, in each tester's own time zone** (not sooner than 20 hours after they joined, only to people who haven't answered, and never after the close at **1:23 AM Pacific on Tuesday, Dec 8**). To change the times: `update public.app_config set value = '2026-12-06 10:00' where key = 'study_after_survey_at';` (first alert), `study_after_survey_at_2` (second alert), and `study_closes_at` (for example `'2026-12-08 01:23 America/Los_Angeles'`).
