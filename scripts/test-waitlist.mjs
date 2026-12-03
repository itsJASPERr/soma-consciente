import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/waitlist.ts';
import { circleConsentVersion, offeringConsentVersion, retreatConsentVersion, waitlistConsentVersion } from '../src/lib/waitlist-consent.ts';

const origin = 'https://www.soma-consciente.com';
const url = origin + '/api/waitlist';
const database = new DatabaseSync(':memory:');
database.exec(readFileSync(new URL('../migrations/0001_waitlist.sql', import.meta.url), 'utf8'));
const legacyContact = 'legacy@example.com';
const legacyDate = '2026-11-25T00:00:00.000Z';
database.prepare('INSERT INTO waitlist_signups (channel, contact, consent_version, consented_at) VALUES (?, ?, ?, ?)')
  .run('email', legacyContact, '1', legacyDate);
database.exec(readFileSync(new URL('../migrations/0002_waitlist_name.sql', import.meta.url), 'utf8'));
database.exec(readFileSync(new URL('../migrations/0003_offering_requests.sql', import.meta.url), 'utf8'));
for (const file of ['0004_whatsapp_inbound_messages.sql', '0005_whatsapp_outbound_replies.sql',
  '0006_whatsapp_reply_diagnostics.sql', '0007_retreat_requests.sql', '0008_retreat_rebates.sql']) {
  database.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'));
}
const selectSignup = database.prepare('SELECT name, consent_version, consented_at FROM waitlist_signups WHERE contact = ?');

const env = {
  WAITLIST_DB: {
    prepare(sql) {
      const statement = database.prepare(sql);
      return { bind: (...values) => ({ run: () => statement.run(...values), first: () => statement.get(...values) ?? null }) };
    },
  },
};

const email = { name: '  María Pérez  ', channel: 'email', contact: 'Prueba@example.com', consent: waitlistConsentVersion };
const whatsapp = {
  name: 'Noa', channel: 'whatsapp', country: 'AR', contact: '011 15 2345-6789', consent: waitlistConsentVersion,
};

async function post(body, overrides = {}, bindings = env) {
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, ...overrides },
    body: JSON.stringify(body),
  });
  const response = await onRequest({ request, env: bindings });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return response;
}

async function submit(...args) {
  return (await post(...args)).status;
}

try {
  assert.deepEqual({ ...selectSignup.get(legacyContact) }, {
    name: null, consent_version: '1', consented_at: legacyDate,
  });
  const get = await onRequest({ request: new Request(url), env });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST');
  assert.equal(await submit(email, {}, {}), 503);
  assert.equal(await submit({ ...email, consent: undefined }), 400);
  assert.equal(await submit({ ...email, consent: 'old' }), 400);
  assert.equal(await submit(email, { Origin: 'https://example.org' }), 403);
  assert.equal(await submit(email, { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await submit({ ...email, extra: 'x'.repeat(3000) }), 413);
  assert.equal(await submit({ ...whatsapp, country: 'BR' }), 400);
  assert.equal(await submit({ ...whatsapp, country: 'ZZ' }), 400);
  assert.equal(await submit({ ...email, contact: 'invalid' }), 400);
  assert.equal(await submit({ ...email, name: undefined }), 400);
  assert.equal(await submit({ ...email, name: '   ' }), 400);
  assert.equal(await submit({ ...email, name: 'a'.repeat(121) }), 400);
  assert.equal(await submit(email), 204);
  const savedEmail = { ...selectSignup.get('prueba@example.com') };
  assert.equal(await submit({ ...email, name: 'Another name', contact: 'prueba@example.com' }), 204);
  assert.deepEqual({ ...selectSignup.get('prueba@example.com') }, savedEmail);
  assert.equal(await submit(whatsapp), 204);
  assert.equal(await submit({ ...whatsapp, contact: '+54 9 11 2345-6789' }), 204);

  assert.equal(await submit({ ...email, name: 'Ana', contact: legacyContact }), 204);
  const renewed = selectSignup.get(legacyContact);
  assert.equal(renewed.name, 'Ana');
  assert.equal(renewed.consent_version, waitlistConsentVersion);
  assert.notEqual(renewed.consented_at, legacyDate);

  const rows = database.prepare(
    'SELECT channel, contact, name, consent_version, consented_at FROM waitlist_signups ORDER BY channel, contact',
  ).all();
  assert.deepEqual(rows.map(({ channel, contact, name, consent_version }) => ({ channel, contact, name, consent_version })), [
    { channel: 'email', contact: legacyContact, name: 'Ana', consent_version: waitlistConsentVersion },
    { channel: 'email', contact: 'prueba@example.com', name: 'María Pérez', consent_version: waitlistConsentVersion },
    { channel: 'whatsapp', contact: '+5491123456789', name: 'Noa', consent_version: waitlistConsentVersion },
  ]);
  for (const { consented_at } of rows) assert.ok(Number.isFinite(Date.parse(consented_at)));
  const request = { ...email, consent: offeringConsentVersion, offering: 'encuentro-enero' };
  assert.equal(await submit({ ...request, offering: 'unknown' }), 400);
  assert.equal(await submit({ ...request, consent: waitlistConsentVersion }), 400);
  assert.equal(await submit({ ...request, consent: undefined }), 400);
  assert.equal(await submit(request), 204);
  assert.equal(await submit({ ...request, name: 'Duplicate' }), 204);
  assert.equal(await submit({ ...request, offering: 'encuentro-febrero' }), 204);
  assert.equal(await submit({ ...request, offering: 'circulos' }), 204);
  const offers = database.prepare(
    'SELECT offering, name, consent_version FROM offering_requests ORDER BY offering',
  ).all().map(row => ({ ...row }));
  assert.deepEqual(offers, [
    { offering: 'circulos', name: 'María Pérez', consent_version: offeringConsentVersion },
    { offering: 'encuentro-enero', name: 'María Pérez', consent_version: offeringConsentVersion },
    { offering: 'encuentro-febrero', name: 'María Pérez', consent_version: offeringConsentVersion },
  ]);
  assert.equal(database.prepare('SELECT COUNT(*) AS total FROM waitlist_signups').get().total, 3);
  const retreat = { ...request, paymentPlan: '2_payments', consent: retreatConsentVersion, rebates: ['with_friend', 'own_tent'] };
  assert.equal(await submit({ ...retreat, consent: offeringConsentVersion }), 400);
  assert.equal(await submit({ ...retreat, rebates: ['unknown'] }), 400);
  assert.equal(await submit({ ...retreat, rebates: ['own_tent', 'own_tent'] }), 400);
  assert.equal(await submit({ ...retreat, paymentPlan: undefined }), 400);
  assert.equal(await submit({ ...retreat, offering: 'circulos' }), 400);
  assert.equal(await submit({ ...retreat, paymentPlan: 'fake' }), 400);
  const first = await post(retreat);
  assert.equal(first.status, 201);
  const receipt = await first.json();
  assert.match(receipt.reference, /^SOMA-[0-9A-F]{12}$/);
  assert.equal(receipt.paymentPlan, '2_payments');
  assert.deepEqual(receipt.rebates, ['with_friend', 'own_tent']);
  const duplicate = await post({ ...retreat, name: 'Changed', paymentPlan: '4_payments', rebates: [] });
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), receipt);
  const february = await post({ ...retreat, offering: 'encuentro-febrero', paymentPlan: 'undecided', rebates: [] });
  const usdRetreat = {
    ...retreat, contact: 'international@example.com',
    paymentPlan: 'usd_single', rebates: ['with_friend', 'usd_own_tent'],
  };
  assert.equal(await submit({ ...usdRetreat, rebates: ['own_tent'] }), 400);
  const usdResponse = await post(usdRetreat);
  assert.equal(usdResponse.status, 201);
  const usdReceipt = await usdResponse.json();
  assert.equal(usdReceipt.paymentPlan, 'usd_single');
  assert.deepEqual(usdReceipt.rebates, ['with_friend', 'usd_own_tent']);
  assert.equal(february.status, 201);
  assert.notEqual((await february.json()).reference, receipt.reference);
  assert.equal(database.prepare('SELECT name FROM offering_requests WHERE reference = ?').get(receipt.reference).name, 'María Pérez');
  const circle = { ...request, offering: 'circulos', consent: circleConsentVersion };
  assert.equal(await submit({ ...circle, offering: 'encuentro-enero' }), 400);
  assert.equal(await submit({ ...circle, paymentPlan: 'single' }), 400);
  assert.equal(await submit({ ...circle, rebates: [] }), 400);
  const circleResponse = await post(circle);
  assert.equal(circleResponse.status, 201);
  const circleReceipt = await circleResponse.json();
  assert.match(circleReceipt.reference, /^SOMA-[0-9A-F]{12}$/);
  assert.equal(circleReceipt.paymentPlan, null);
  assert.deepEqual(circleReceipt.rebates, []);
  const repeatCircle = await post(circle);
  assert.equal(repeatCircle.status, 200);
  assert.deepEqual(await repeatCircle.json(), circleReceipt);
  console.log('PASS: signup requests are routed by offer, deduplicate per offer, and preserve prior waitlist entries.');
} finally {
  database.close();
}
