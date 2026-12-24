/**
 * APP-11 (full fix 2026-12-23): "Enable Required Details" (Contacts, Records): a failed read is an error the page shows,
 * never "switched off"; a deliberate off stays off. Stand-in database client; the real route handlers.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as contacts from '../routes/contacts';
import * as records from '../routes/records';

const fake = (answer: { data: any; error: any }) => ({
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => answer }) }) }),
});

for (const [name, mod, routes, col] of [
  ['contacts', contacts, contacts.contactRoutes, 'contacts_required_enabled'],
  ['records', records, records.recordRoutes, 'records_required_enabled'],
] as const) {
  const route = (routes as any[]).find((r) => r.method === 'GET' && r.path === `/api/${name}/settings`);
  const run = async (answer: { data: any; error: any }) => {
    (mod as any).requiredSettingDeps.admin = () => fake(answer);
    return route.handler({} as any);
  };
  test(`${name}: on, off, no row, and a failed read`, async () => {
    assert.equal((await run({ data: { [col]: true }, error: null })).body.required, true);
    assert.equal((await run({ data: { [col]: false }, error: null })).body.required, false, 'a deliberate off');
    assert.equal((await run({ data: null, error: null })).body.required, false, 'no row = off');
    await assert.rejects(run({ data: null, error: { message: 'down' } }), (e: any) => e.status === 503);
  });
}
