/**
 * The details of an account (name, e-mail, phone, note, specialisation, experience) are edited in four places: Edit account, Coach profile,
 * and the person's own Profile and My Coach Profile. Each sends only what was changed there, with what it was when the form got it; when
 * somebody else changed the same detail meanwhile, both values are shown and nothing is saved (2027-01-01, lib/formChanges.ts).
 */
import React, { useState } from 'react';
import { ACCOUNT_DETAILS, type AccountDetail } from '../../../shared/accounts';
import { FormConflict } from '../../components/FormConflict';
import { ApiError } from '../../lib/api';
import { changedFields, type Opened, startFrom } from '../../lib/formChanges';

export type Details = Partial<Record<AccountDetail, string>>;

const LABELS: Record<AccountDetail, string> = {
  full_name: 'Full name', contact_email: 'Email', phone: 'Phone', availability: 'Note about availability', specialization: 'Specialisation', experience: 'Experience',
};
/** Only the details of a form, as they are saved: an empty box is "", which the database compares like "nothing". */
const asSaved = (form: Details): Details => Object.fromEntries(ACCOUNT_DETAILS.filter((k) => form[k] !== undefined).map((k) => [k, form[k]!.trim()]));

/** `take` puts values into the boxes of the form; `button` = what its save button says. */
export function useAccountDetails(form: Details, take: (values: Details) => void, button: string) {
  const [opened, setOpened] = useState<Opened<Details>>(() => ({ fields: asSaved(form), seen: asSaved(form) }));
  const [conflict, setConflict] = useState<Details | null>(null);
  const change = () => changedFields(opened, asSaved(form));
  const settle = (theirs: Details, mine: boolean) => {
    if (!mine) take(theirs);
    setOpened((o) => startFrom(o, theirs));
    setConflict(null);
  };
  return {
    /** The form was filled with these values. */
    start: (values: Details) => { setOpened({ fields: asSaved(values), seen: asSaved(values) }); setConflict(null); },
    /** New values from the database while the form is open: they go into the boxes nobody typed in; a typed one is asked about at the save. */
    follow: (values: Details) => {
      const typed = change().fields;
      const fresh = Object.fromEntries(Object.entries(values).filter(([k]) => !(k in typed))) as Details;
      take(fresh);
      setOpened((o) => startFrom(o, asSaved(fresh)));
    },
    /** What to send: the changed details and what they were. */
    change,
    /** The details were saved: the next save starts from them. */
    saved: (values: Details) => setOpened((o) => startFrom(o, values)),
    /** True = the save met somebody else's change; the box below asks. */
    isConflict: (err: unknown): boolean => {
      if (!(err instanceof ApiError) || err.code !== 'stale' || !err.details?.current) return false;
      setConflict(Object.fromEntries(Object.entries(err.details.current).map(([k, v]) => [k, v == null ? '' : String(v)])));
      return true;
    },
    /** Save stays off while the box is open. */
    asking: conflict !== null,
    box: conflict && <FormConflict theirs={conflict} mine={asSaved(form)} labels={LABELS} button={button} onTake={() => settle(conflict, false)} onKeep={() => settle(conflict, true)} />,
  };
}
