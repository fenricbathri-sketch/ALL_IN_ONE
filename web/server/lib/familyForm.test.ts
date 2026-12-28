/**
 * The family app's staff forms (src/features/family/familyForm.ts): the checks are the database's
 * own, word for word (so a form never lets through what the database refuses with a constraint name, and never refuses
 * what it takes), and each change sends only what changed. npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  alsoCovers, COLOUR, COLOUR_KEYS, CONSENT_VERSION, EMAIL, LINK, LINK_KEYS, PHONE, cleanGuardians, createBody, draftOf, emptyGuardian,
  familiesByStudent, familyErrors, familyPatch, settingsDraftOf, settingsErrors, settingsPatch, withCard,
  loginBody, messageErrors, noticeDates, studentLogins, withAnswer, type FamilyNotice,
  type FamilyAppSettings, type FamilyCard,
} from '../../src/features/family/familyForm';

const SQL = readFileSync(new URL('../../supabase/migrations/20261231254000_family_app.sql', import.meta.url), 'utf8');

const card = (over: Partial<FamilyCard> = {}): FamilyCard => ({
  id: 'f1', display_name: 'Made-up Family', signin_email: 'parent@example.invalid', status: 'active', disabled_reason: null,
  created_at: '2026-12-24T00:00:00Z', children: [{ student_id: 's1', name: 'Child (made up)', student_code: 'X0001', status: 'current' }],
  guardians: [{ relation: 'Mother', name: 'Made-up Parent', phone: '+91 00000 00001' }], code: null, devices: 0, deletion_requested: false, ...over,
});
const settings: FamilyAppSettings = {
  enabled: false, otp_mode: 'when_email', code_days: 30, code_max_uses: 10, consent_version: '2026-12', consent_text: null,
  city: null, quote_text: null, quote_author: null, links: {}, theme: {}, updated_at: null,
};

test('the form\'s rules are the database\'s, word for word', () => {
  for (const re of [EMAIL, PHONE, COLOUR, CONSENT_VERSION, LINK]) {
    const src = re.source.replace(/\\\//g, '/');
    assert.ok(SQL.includes(`'${src}'`), `${src} is not in the migration`);
  }
  assert.ok(SQL.includes(`not in (${LINK_KEYS.map((k) => `'${k}'`).join(', ')})`), 'the link keys');
  assert.ok(SQL.includes(`not in (${COLOUR_KEYS.map((k) => `'${k}'`).join(', ')})`), 'the colour keys');
  for (const rule of ['char_length(btrim(display_name)) between 1 and 80', 'char_length(btrim(name)) between 1 and 80', 'char_length(btrim(relation)) between 1 and 40',
                      'code_days between 1 and 365', 'code_max_uses between 1 and 100', 'char_length(consent_text) between 20 and 2000',
                      'char_length(city) <= 80', 'char_length(quote_text) <= 200', 'char_length(quote_author) <= 80', "char_length(e.value #>> '{}') > 300",
                      'jsonb_array_length(p_guardians) > 4', 'cardinality(p_students) > 8']) {
    assert.ok(SQL.includes(rule), `the database no longer says: ${rule}`);
  }
});

test('a family: blank guardian rows are left out; a row with anything typed needs a name; e-mails and phones are checked', () => {
  const rows = [emptyGuardian(), { relation: '', name: ' Made-up Parent ', phone: '', email: ' Parent@Example.Invalid ' }];
  assert.deepEqual(cleanGuardians(rows), [{ relation: 'Parent', name: 'Made-up Parent', email: 'parent@example.invalid' }]);
  const ok = { display_name: 'Made-up Family', signin_email: '', guardians: rows, student_ids: ['s1'] };
  assert.deepEqual(familyErrors(ok, true), {});
  const bad = familyErrors({
    display_name: '  ', signin_email: 'not-an-email', student_ids: [],
    guardians: [{ relation: 'Mother', name: '', phone: '12', email: '' }, { relation: 'Father', name: 'X', phone: '', email: 'x@y' }],
  }, true);
  assert.deepEqual(Object.keys(bad).sort(), ['display_name', 'guardian.0.name', 'guardian.0.phone', 'guardian.1.email', 'signin_email', 'students']);
  assert.ok(!('students' in familyErrors({ ...ok, student_ids: [] }, false)), 'an edit picks no students');
  assert.ok('students' in familyErrors({ ...ok, student_ids: Array.from({ length: 9 }, (_, i) => `s${i}`) }, true));
  assert.ok('guardians' in familyErrors({ ...ok, guardians: Array.from({ length: 5 }, () => ({ ...emptyGuardian(), name: 'Made-up' })) }, true));
  assert.deepEqual(createBody(ok), { display_name: 'Made-up Family', signin_email: null, student_ids: ['s1'], guardians: cleanGuardians(rows) });
});

test('an edit sends only what changed; an empty e-mail clears it; the same e-mail in other letters is no change', () => {
  const f = card();
  assert.equal(familyPatch(f, draftOf(f)), null);
  assert.equal(familyPatch(f, { ...draftOf(f), signin_email: ' PARENT@example.invalid ' }), null);
  assert.deepEqual(familyPatch(f, { ...draftOf(f), signin_email: '' }), { signin_email: '' });
  assert.deepEqual(familyPatch(f, { ...draftOf(f), display_name: 'Made-up Family 2' }), { display_name: 'Made-up Family 2' });
  const g = draftOf(f);
  g.guardians[0].phone = '';
  assert.deepEqual(familyPatch(f, g), { guardians: [{ relation: 'Mother', name: 'Made-up Parent' }] });
});

test('the app\'s settings: only what changed; links https only, colours #RRGGBB; emptied links and colours go as an empty set', () => {
  const d = settingsDraftOf(settings);
  assert.equal(settingsPatch(settings, d), null);
  assert.deepEqual(settingsErrors(d), {});
  assert.deepEqual(settingsPatch(settings, { ...d, enabled: true, city: ' Made-up City ' }), { enabled: true, city: 'Made-up City' });
  const bad = settingsErrors({ ...d, code_days: '0', code_max_uses: '2.5', consent_version: 'a b', consent_text: 'too short',
    links: { ...d.links, website: 'http://example.invalid' }, theme: { ...d.theme, primary: 'red' } });
  assert.deepEqual(Object.keys(bad).sort(), ['code_days', 'code_max_uses', 'consent_text', 'consent_version', 'links.website', 'theme.primary']);
  const saved = { ...settings, links: { website: 'https://example.invalid' }, theme: { primary: '#112233' } };
  const sd = settingsDraftOf(saved);
  assert.equal(settingsPatch(saved, sd), null);
  assert.deepEqual(settingsPatch(saved, { ...sd, links: { ...sd.links, website: '' }, theme: { ...sd.theme, accent: '#445566' } }),
    { links: {}, theme: { primary: '#112233', accent: '#445566' } });
  assert.deepEqual(settingsPatch({ ...settings, consent_text: 'A made-up consent text, long enough.' }, settingsDraftOf(settings)), { consent_text: '' },
    'an emptied text goes back to the standard one');
});

test('a changed family redraws in place; a new one goes in name order; one the caller no longer sees goes', () => {
  const a = card({ id: 'a', display_name: 'Alpha (made up)' });
  const c = card({ id: 'c', display_name: 'Charlie (made up)' });
  const list = [a, c];
  assert.deepEqual(withCard(list, 'c', { ...c, devices: 2 }).map((f) => [f.id, f.devices]), [['a', 0], ['c', 2]]);
  assert.deepEqual(withCard(list, 'b', card({ id: 'b', display_name: 'Bravo (made up)' })).map((f) => f.id), ['a', 'b', 'c']);
  assert.deepEqual(withCard(list, 'a', null).map((f) => f.id), ['c']);
  assert.deepEqual([...familiesByStudent(list).entries()], [['s1', ['Alpha (made up)', 'Charlie (made up)']]]);
});

test('leave notices and messages: the dates in words, an answer in its place, the database\'s message rules', () => {
  assert.equal(noticeDates({ from_date: '2026-12-25', to_date: '2026-12-25' }), '25 Dec 2026');
  assert.equal(noticeDates({ from_date: '2026-12-30', to_date: '2027-01-02' }), '30 Dec 2026 to 2 Jan 2027 (4 days)');
  const n = (id: string) => ({ id, status: 'sent', staff_reply: null }) as FamilyNotice;
  assert.deepEqual(withAnswer([n('a'), n('b')], 'b', 'accepted', 'Noted').map((x) => [x.id, x.status, x.staff_reply]), [['a', 'sent', null], ['b', 'accepted', 'Noted']]);
  const sql2 = readFileSync(new URL('../../supabase/migrations/20261231254000_family_app.sql', import.meta.url), 'utf8');
  assert.match(sql2, /char_length\(v_title\) not between 3 and 120 or char_length\(v_body\) not between 1 and 500/);
  assert.deepEqual(Object.keys(messageErrors({ title: ' ab ', body: ' ' })), ['title', 'body']);
  assert.deepEqual(messageErrors({ title: 'abc', body: 'x'.repeat(500) }), {});
  assert.ok(messageErrors({ title: 'abc', body: 'x'.repeat(501) }).body);
});

test('student logins: every current student once per login, with the state staff act on; a past student is not listed', () => {
  const s = (id: string, status = 'current') => ({ id, full_name: `Child ${id}`, student_code: null, level: 1, status });
  const child = (id: string) => ({ student_id: id, name: `Child ${id}`, student_code: null, status: 'current' });
  const code = { hint: 'AB12', expires_at: '2027-01-01T00:00:00Z', uses: 0, max_uses: 10 };
  const rows = studentLogins([s('none'), s('ready'), s('in'), s('no_code'), s('off'), s('del'), s('two'), s('past', 'past')], [
    card({ id: 'a', children: [child('ready'), child('two'), child('past')], code }),
    card({ id: 'b', children: [child('in'), child('two')], code, devices: 2 }),
    card({ id: 'c', children: [child('no_code')] }),
    card({ id: 'd', children: [child('off')], status: 'disabled', code: null }),
    card({ id: 'e', children: [child('del')], deletion_requested: true, devices: 1 }),
  ]);
  assert.deepEqual(rows.map((r) => [r.student.id, r.family?.id ?? null, r.state]), [
    ['none', null, 'none'], ['ready', 'a', 'ready'], ['in', 'b', 'in'], ['no_code', 'c', 'no_code'], ['off', 'd', 'off'], ['del', 'e', 'deletion'],
    ['two', 'a', 'ready'], ['two', 'b', 'in'],   // parents who live apart: one row for each login
  ]);
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  // a login made from the row passes the form's own rules, however long the name
  const body = loginBody(`  ${'N'.repeat(120)}`, 's1');
  assert.deepEqual([body.display_name.length, body.student_id], [80, 's1']);
  assert.deepEqual(familyErrors({ display_name: body.display_name, signin_email: '', guardians: [], student_ids: [body.student_id] }, true), {});
  // a new code changes the login of the others too, and says so
  assert.equal(alsoCovers(card({ children: [child('a')] }), 'a'), '');
  assert.equal(alsoCovers(card({ children: [child('a'), child('b')] }), 'a'), 'Child b');
});
