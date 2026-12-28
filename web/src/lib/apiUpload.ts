/**
 * Like apiFetch for one big JSON body, with the share already sent (fetch cannot tell it): same sign-in,
 * error kinds and live check afterwards. Aborted by the signal; stopped after two minutes without an answer.
 */
import { ApiError } from './api';
import { getSupabase } from './supabase';

export async function apiUpload<T = any>(path: string, body: unknown, onProgress: (share: number) => void, signal?: AbortSignal): Promise<T> {
  const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError(0, 'The upload was stopped.', 'aborted'));
    const x = new XMLHttpRequest();
    x.open('PUT', path);
    x.timeout = 120_000;
    for (const [k, v] of Object.entries({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) })) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onerror = () => reject(new ApiError(0, 'The connection was lost before the server answered.', 'network'));
    x.ontimeout = () => reject(new ApiError(0, 'The upload took too long. Check the connection and try again.', 'timeout'));
    x.onabort = () => reject(new ApiError(0, 'The upload was stopped.', 'aborted'));
    x.onload = () => {
      let payload: any = {};
      try {
        payload = JSON.parse(x.responseText);
      } catch {
        /* non-JSON */
      }
      if (x.status < 200 || x.status > 299 || payload?.success === false) {
        const text = x.status === 413 ? 'The picture is too large for the server.' : `Request failed (${x.status}).`;
        return reject(new ApiError(x.status, payload?.error || text, payload?.code, payload?.details));
      }
      window.dispatchEvent(new Event('cm-own-write'));
      resolve(payload as T);
    };
    signal?.addEventListener('abort', () => x.abort(), { once: true });
    x.send(JSON.stringify(body));
  });
}
