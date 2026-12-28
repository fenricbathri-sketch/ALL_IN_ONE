/**
 * The family app's error words: the app knows validation, session_expired, family_disabled,
 * not_found, rate_limited, upgrade_required, maintenance. The portal's own words are turned into these for every
 * /api/family/v1 answer (core/router.ts applies it, so the router's own checks are covered too).
 */
import { HttpError } from '../core/http';

export function familyError(err: unknown): unknown {
  if (!(err instanceof HttpError)) return err;
  if (err.code === 'invalid') return new HttpError(400, err.message, 'validation', err.details);
  // a refusal: for a family nothing but "not found" (no ids can be probed)
  if (err.code === 'forbidden') return new HttpError(404, 'Not found.', 'not_found');
  return err;
}
