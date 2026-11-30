# Testing the MedNest web beta

Use made-up names and medicines. You need two devices or two different browsers (for example, Chrome and Safari, or your phone and a laptop), because each browser stays signed in to one account.

## 1. The patient (Device A)

1. Open the beta link and choose **Create an account → I take medicines**. Use a first name like "Tom" and any email you can type (it isn't checked during the beta).
2. Tap **Add a medicine**. Enter a made-up name, pick a time a few minutes from now with **Another time** (for example, 2:15 PM), and save.
3. Add a second medicine at the same time. On **Today**, both appear together under that time.

## 2. Invite a family member

1. On Device A, open **Family → Create and share an invite**. Copy the link (or note the 8-letter code).
2. On Device B, open the link. Choose **Create an account → I help a family member** ("Dave").
3. Back on Device A, **Family** shows Dave's request. Choose whether he gets missed-dose alerts and whether he can confirm doses for Tom, then **Approve**. (Everyone approved can add and change Tom's medicines; Tom is alerted about each change.)
4. Device B's **My people** now shows Tom. Dave sees nothing until Tom approves.

## 3. Confirm a dose

1. When the dose time arrives, Device A shows **Due now** (and an alert in **Alerts**).
2. Tap **I took my … medicines** on Device A.
3. Within a few seconds, Device B shows the time confirmed, without refreshing.
4. Tap **Undo** on Device A: Device B updates again.

## 4. A missed dose

1. On Device A, open **Settings** and set *Alert my family if a dose isn't confirmed within* to **15 minutes**.
2. Add a medicine for a time 2–3 minutes from now, and don't confirm it.
3. At that time, Device A gets a reminder. 15 minutes later, Device B gets **"Tom hasn't confirmed the … medicines"** in Alerts (and as a device notification if turned on). The server checks every minute, so allow up to 2 minutes.
4. On Device B, tap **Send Tom a reminder**. Device A shows it.
5. Now confirm on Device A. Device B gets **"Tom confirmed the … medicines."**

## 5. Notifications on a device

Open **Settings → Notifications on this device → Turn on**.

| Where | What to expect |
| --- | --- |
| Chrome, Edge or Firefox on a computer or Android | Notifications while the tab is open; also when closed once the push sender is set up |
| iPhone or iPad | First add the site to the Home Screen (Share → Add to Home Screen), open it from there, then turn notifications on (iOS 16.4 or later) |
| Safari on a Mac | Works in recent versions; allow notifications when asked |

Alerts always appear in the **Alerts** tab, even with notifications off.

## 6. Things to try to break

- Sign in as Dave and try to open another person's page link: you'll see "You don't have access."
- Remove Dave from Tom's circle: Dave's view empties immediately.
- Put Device B in a different time zone (Settings shows it): times are still Tom's, labeled with his zone, e.g. "(Eastern Time)".
- Delete an account in Settings: everything for that account is erased.

## Reporting problems

Note the device, browser, the account role, what you tapped and what you expected.

For the structured family pilot (roles, tasks and the optional survey), see [PILOT.md](PILOT.md).
