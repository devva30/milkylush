// Confirms a new subscription to the customer over WhatsApp.
//
// Runs often rather than daily: a confirmation is only reassuring if it arrives
// while the customer still remembers subscribing.

// Subscriptions live under each hub (hubs/{hubId}/subscriptions). Only recently
// created ones are read, hub by hub.
import { connect, getAutomations } from '../lib/firestore.mjs';
import { recentSince, hubRefs, usersById, customerIdOf } from '../lib/records.mjs';
import { templateSpec, sendTemplate, normalizePhone, apiKey, campaignId } from '../lib/getgabs.mjs';

// A scheduled function is stopped after 30 seconds and one send to Getgabs takes
// about 3.5, so five per run is what fits. A run killed part-way leaves a record
// claimed but never sent. The next run takes the rest.
const MAX_PER_RUN = 5;

const SETTINGS_PATH = ['settings', 'subscription_confirmation'];

// "pending" means the mobile app flagged this subscription for confirmation, so
// it still needs acting on. Anything else means done or deliberately skipped.
const PENDING = 'pending';
const alreadyHandled = (s) =>
  Boolean(s.confirmationWhatsappStatus) && s.confirmationWhatsappStatus !== PENDING;

// A subscription is only confirmed once it is paid. The app creates it as
// pending_payment before opening Razorpay, so a customer who backs out leaves a
// record that was never paid for; confirming those told people their plan was
// set up when it was not. Unpaid ones are left unmarked on purpose, so they are
// confirmed later if the payment does go through and the status becomes active.
const CONFIRMABLE = new Set(['active', 'paused']);
const readyToConfirm = (s) => !alreadyHandled(s) && CONFIRMABLE.has(s.status);

/** The template shows a readable date, not the ISO value stored in Firestore. */
const formatDate = (value) => {
  const parts = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!parts) return '';
  const [, y, m, d] = parts;
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const productNameOf = (s) =>
  s.product?.name || s.productName || s.planName || 'MilkyLush Subscription';

export default async () => {
  if (!apiKey() || !campaignId()) {
    console.error('Getgabs is not configured; set GETGABS_API_KEY and GETGABS_CAMPAIGN_ID');
    return;
  }

  const db = await connect();
  const settingsRef = db.collection(SETTINGS_PATH[0]).doc(SETTINGS_PATH[1]);
  const settings = await settingsRef.get();

  // First ever run: every subscription that already exists predates this
  // feature and must not be confirmed retrospectively. Marking them is what
  // stops one run messaging the entire customer base.
  if (!settings.exists || settings.data()?.initialized !== true) {
    const subs = await db.collectionGroup('subscriptions').get(); // the one time all are read
    let marked = 0;
    for (const snap of subs.docs) {
      const sub = snap.data();
      if (alreadyHandled(sub) || sub.confirmationWhatsappStatus === PENDING) continue;
      await snap.ref.set( { confirmationWhatsappStatus: 'skipped_existing' }, { merge: true });
      marked++;
    }
    await settingsRef.set(
      { initialized: true, initializedAt: new Date().toISOString(), markedExisting: marked },
      { merge: true }
    );
    console.log(`first run: marked ${marked} existing subscription(s) as skipped, confirmed nobody`);
    return;
  }

  const rule = (await getAutomations(db)).subscriptionConfirmation;
  if (!rule.enabled) {
    console.log('subscription confirmation is switched off in the admin panel');
    return;
  }

  const since = recentSince();
  const perHub = await Promise.all(
    (await hubRefs(db)).map((hub) => hub.collection('subscriptions').where('createdAt', '>=', since).get())
  );
  const pending = perHub.flatMap((q) => q.docs).filter((snap) => readyToConfirm(snap.data())).slice(0, MAX_PER_RUN);
  if (pending.length === 0) {
    console.log('no new subscriptions to confirm');
    return;
  }

  const userById = await usersById(db, pending.map((snap) => customerIdOf(snap.data())));

  let spec;
  try {
    spec = await templateSpec(rule.template);
  } catch (err) {
    console.error(`could not load template ${rule.template}: ${err.message}`);
    return;
  }

  for (const snap of pending) {
    const sub = snap.data();
    const user = userById.get(customerIdOf(sub));
    const phone = normalizePhone(user?.phone || user?.phoneNumber || user?.mobile || sub.customerPhone);
    const name = user?.name || sub.customerName || 'Valued Customer';

    if (!phone) {
      // Some subscriptions point at a userId with no matching customer record.
      await snap.ref.set( { confirmationWhatsappStatus: 'no_phone' }, { merge: true });
      console.warn(`skipping ${snap.id}: no phone for user ${customerIdOf(sub)}`);
      continue;
    }

    // Claiming in a transaction stops a retried run confirming twice.
    const claimed = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(snap.ref);
      if (!fresh.exists || !readyToConfirm(fresh.data())) return false;
      tx.update(snap.ref, { confirmationWhatsappStatus: 'sending' });
      return true;
    });
    if (!claimed) continue;

    // The approved template carries three body values: customer, product, date.
    const filled = JSON.parse(JSON.stringify(spec));
    for (const component of filled.template?.components ?? []) {
      if (component.type?.toUpperCase() !== 'BODY' || !component.parameters?.length) continue;
      const values = [name, productNameOf(sub), formatDate(sub.startDate) || formatDate(sub.endDate)];
      component.parameters = component.parameters.map((param, i) => ({
        type: 'text',
        text: values[i] ?? param.text ?? '',
      }));
    }

    const result = await sendTemplate(filled, phone, name);

    await snap.ref.set(
      {
        confirmationWhatsappStatus: result.success ? 'sent' : 'failed',
        confirmationWhatsappSentAt: new Date().toISOString(),
        confirmationWhatsappError: result.success ? null : result.error,
      },
      { merge: true }
    );

    console.log(
      result.success
        ? `confirmed ${name} (${phone}) for ${snap.id}`
        : `confirmation failed for ${name} (${phone}): ${result.error}`
    );

    // Pace the run so a burst does not trip Getgabs rate limiting.
    await new Promise((r) => setTimeout(r, 400));
  }
};

export const config = { schedule: '*/10 * * * *' };
