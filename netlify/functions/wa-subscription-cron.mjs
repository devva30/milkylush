// Warns customers the day before their subscription ends.
//
// Runs once a day rather than every few minutes: an expiry reminder is tied to a
// calendar day, not to the minute, and sending it at a civil hour matters more
// than sending it promptly. 03:30 UTC is 09:00 IST.

// Subscriptions live under each hub (hubs/{hubId}/subscriptions). Only active
// ones are read, hub by hub, and then only the customers who are due.
import { connect, getAutomations } from '../lib/firestore.mjs';
import { hubRefs, usersById, customerIdOf } from '../lib/records.mjs';
import { templateSpec, sendTemplate, normalizePhone, apiKey, campaignId } from '../lib/getgabs.mjs';

// A scheduled function is stopped after 30 seconds and one send to Getgabs takes
// about 3.5, so five per run is what fits. The reminder is for one calendar day, so
// it runs hourly through the morning and each run takes the next five.
const MAX_PER_RUN = 5;

const startOfDay = (value) => {
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
};

export default async () => {
  if (!apiKey() || !campaignId()) {
    console.error('Getgabs is not configured; set GETGABS_API_KEY and GETGABS_CAMPAIGN_ID');
    return;
  }

  const db = await connect();
  const rule = (await getAutomations(db)).subscriptionExpiry;

  if (!rule.enabled) {
    console.log('subscription expiry reminder is switched off in the admin panel');
    return;
  }

  const today = startOfDay(new Date());
  const daysBefore = Number(rule.daysBefore) || 1;

  const perHub = await Promise.all(
    (await hubRefs(db)).map((hub) => hub.collection('subscriptions').where('status', '==', 'active').get())
  );

  const due = perHub.flatMap((q) => q.docs).filter((snap) => {
    const s = snap.data();
    if (s.status !== 'active') return false;

    const end = startOfDay(s.endDate);
    if (!end) return false;
    if (Math.round((end - today) / 86400000) !== daysBefore) return false;

    // Keyed by endDate, so a customer who renews is warned again before the new
    // end date rather than being permanently marked as already reminded.
    return s.expiryAlertForEndDate !== s.endDate;
  });

  if (due.length === 0) {
    console.log(`no subscriptions ending in ${daysBefore} day(s)`);
    return;
  }

  let spec;
  try {
    spec = await templateSpec(rule.template);
  } catch (err) {
    console.error(`could not load template ${rule.template}: ${err.message}`);
    return;
  }

  const batch = due.slice(0, MAX_PER_RUN);
  const userById = await usersById(db, batch.map((snap) => customerIdOf(snap.data())));

  for (const snap of batch) {
    const sub = snap.data();
    const user = userById.get(customerIdOf(sub));
    const phone = normalizePhone(user?.phone || user?.phoneNumber || user?.mobile || sub.customerPhone);

    if (!phone) {
      // 12 of these subscriptions point at a userId with no customer record.
      console.warn(`skipping ${snap.id}: no phone for user ${customerIdOf(sub)}`);
      continue;
    }

    // Claiming in a transaction stops a retried run from warning twice.
    const claimed = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(snap.ref);
      if (!fresh.exists) return false;
      if (fresh.data().expiryAlertForEndDate === sub.endDate) return false;
      tx.update(snap.ref, { expiryAlertForEndDate: sub.endDate });
      return true;
    });
    if (!claimed) continue;

    const name = user?.name || sub.customerName || 'Valued Customer';

    // The template carries one body variable, which Getgabs' own example fills
    // with a number of days.
    const withDays = JSON.parse(JSON.stringify(spec));
    for (const component of withDays.template?.components ?? []) {
      if (component.type?.toUpperCase() === 'BODY' && component.parameters?.length) {
        component.parameters[0] = { type: 'text', text: String(daysBefore) };
      }
    }

    const result = await sendTemplate(withDays, phone, name);

    await snap.ref.set(
      {
        expiryAlertStatus: result.success ? 'sent' : 'failed',
        expiryAlertSentAt: new Date().toISOString(),
        expiryAlertError: result.success ? null : result.error,
      },
      { merge: true }
    );

    console.log(
      result.success
        ? `expiry reminder sent to ${name} (${phone}) for ${snap.id}`
        : `expiry reminder failed for ${name} (${phone}): ${result.error}`
    );

    // Pace the run so a batch does not trip Getgabs rate limiting.
    await new Promise((r) => setTimeout(r, 400));
  }
};

// 03:30 to 06:30 UTC, which is 09:00 to 12:00 IST.
export const config = { schedule: '30 3-6 * * *' };
