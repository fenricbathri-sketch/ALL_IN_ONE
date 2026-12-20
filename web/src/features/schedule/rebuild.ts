/**
 * M0.06 — saving the engine settings and uploading the master Excel build the month on screen again and show the outcome as
 * a message (everybody else builds with the one button on Month plans). A published (locked) month is never rebuilt: the
 * message says so and changes reach it through the Action Center / Day Planner instead.
 */
import { toast } from '../../components/ui';
import { refreshLiveVersion } from '../../lib/useLiveVersion';
import { screenMonth } from '../../lib/scheduleMonth';
import { scheduling } from './engineApi';
import { monthLabel } from './shared';

let running: Promise<void> | null = null;

export function rebuildMonth(month: string = screenMonth()): Promise<void> {
  if (running) return running;
  const label = monthLabel(month);
  running = (async () => {
    try {
      let r = await scheduling.build(month);
      for (let i = 0; !r.done && i < 90; i++) {
        await new Promise((res) => setTimeout(res, 2000));
        r = await scheduling.buildStatus(r.task_id!, month, null);
      }
      refreshLiveVersion();
      if (!r.done) {
        toast.show(`${label} is still building — check Month plans in a minute.`, { tone: 'info' });
        return;
      }
      if (r.protected) {
        toast.show(r.reason || `${label} is locked, so it was not rebuilt.`, { tone: 'info', timeout: 10_000 });
        return;
      }
      const s = r.summary || {};
      toast.show(`${label} is built: ${s.classes ?? 0} classes${s.students_short ? ` · ${s.students_short} need you` : ''}.`, {
        detail: 'Check the Action Center, then publish it on Month plans.',
      });
    } catch (e: any) {
      if (e?.code === 'locked') {
        toast.show(`${label} is published, so it is locked and was not rebuilt. Changes reach it through the Action Center and the Day Planner.`, { tone: 'info', timeout: 10_000 });
        return;
      }
      toast.show(`Couldn't build ${label}: ${e?.message || 'unknown error'}`, { tone: 'danger' });
    } finally {
      running = null;
    }
  })();
  return running;
}
