/**
 * Student profile → FIDE (docs/features/06 B): the current ID and rating of each format ("Unrated" when there is none)
 * and the append-only history per format — date, rating, change (+/−), source. Tournament names show only after the
 * Achievements / Records page is unlocked (features/04 B); the profile FIDE itself is not locked (Q24).
 */
import React, { useEffect, useState } from 'react';
import { Badge, Card, CardHeader, EmptyState, Skeleton } from '../../components/ui';
import { FIDE_FORMATS, FIDE_LABELS, FideRecord, fideOf, formatFideRating } from '../../../shared/fide';
import { FideHistoryRow, lifecycle, niceDate } from './lifecycle';
import { LineChart, slot } from '../../components/charts';

const SOURCE: Record<FideHistoryRow['source'], string> = { registration: 'Registration', tournament_record: 'Tournament', manual_correction: 'Correction' };

export const FideHistoryCard: React.FC<{ studentId: string; current: FideRecord }> = ({ studentId, current }) => {
  const [rows, setRows] = useState<FideHistoryRow[] | null>(null);
  const [withRecords, setWithRecords] = useState(false);
  const [err, setErr] = useState('');
  // A new student clears the card; a reload of the same student (live check, own save) keeps the old line until the
  // new history arrives, so the chart glides instead of flashing a skeleton. `current` is compared by value.
  const currentKey = JSON.stringify(current ?? null);
  useEffect(() => setRows(null), [studentId]);
  useEffect(() => {
    let live = true;
    setErr('');
    lifecycle.fideHistory(studentId, true)
      .then((r) => { if (live) { setRows(r); setWithRecords(true); } })
      .catch(() => lifecycle.fideHistory(studentId, false).then((r) => { if (live) { setRows(r); setWithRecords(false); } }).catch((e) => live && setErr(e.message)));
    return () => { live = false; };
  }, [studentId, currentKey]);
  return (
    <Card>
      <CardHeader title="FIDE" subtitle="Each format has its own FIDE ID and rating. The history is kept for good; a newer FIDE tournament record updates the current rating." />
      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        {FIDE_FORMATS.map((f) => {
          const c = fideOf(current, f);
          const r = formatFideRating(c.rating);
          return (
            <div key={f} className="rounded-md border border-border p-3">
              <div className="text-xs text-fg-muted">{FIDE_LABELS[f]}</div>
              <div className={r === 'Unrated' ? 'text-lg text-fg-muted' : 'text-lg font-semibold text-fg'}>{r}</div>
              <div className="text-xs text-fg-muted">FIDE ID {c.id || '—'}</div>
            </div>
          );
        })}
      </div>
      {err ? <p className="text-sm text-danger-700">{err}</p> : rows === null ? <Skeleton lines={3} /> : rows.length === 0 ? (
        <EmptyState compact title="No FIDE history yet" description="Ratings typed at registration and FIDE tournament records appear here." />
      ) : (
        <div className="space-y-3">
          <RatingLine rows={rows} />
          {FIDE_FORMATS.filter((f) => rows.some((r) => r.format === f)).map((f) => (
            <div key={f}>
              <p className="text-xs font-medium text-fg-muted mb-1">{FIDE_LABELS[f]}</p>
              <ul className="divide-y divide-border text-sm">
                {rows.filter((r) => r.format === f).map((r) => (
                  <li key={r.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {niceDate(r.rated_on)} · <b>{formatFideRating(r.rating)}</b>
                      {r.change != null && r.change !== 0 && <span className={r.change > 0 ? 'text-success-700 ml-1' : 'text-danger-700 ml-1'}>{r.change > 0 ? `+${r.change}` : r.change}</span>}
                      {r.fide_id && r.previous_fide_id && r.fide_id !== r.previous_fide_id && <span className="text-xs text-fg-muted ml-1">ID {r.previous_fide_id} → {r.fide_id}</span>}
                      {r.tournament_name && <span className="text-xs text-fg-muted ml-1">· {r.tournament_name}</span>}
                    </span>
                    <Badge tone={r.source === 'tournament_record' ? 'primary' : 'neutral'}>{SOURCE[r.source]}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!withRecords && rows.some((r) => r.source === 'tournament_record') && <p className="text-xs text-fg-muted">Unlock Achievements to see the tournament names.</p>}
        </div>
      )}
    </Card>
  );
};

/** Rating over time, one line per format; a rating holds until the next one (UI_REDESIGN_PROMPT.md section 6). */
const RatingLine: React.FC<{ rows: FideHistoryRow[] }> = ({ rows }) => {
  const rated = rows.filter((r) => r.rating != null);
  const dates: string[] = Array.from(new Set<string>(rated.map((r) => String(r.rated_on)))).sort();
  if (dates.length < 2) return null;
  const series = FIDE_FORMATS.filter((f) => rated.some((r) => r.format === f)).map((f, i) => {
    let last: number | null = null;
    const values = dates.map((d) => {
      const hit = rated.filter((r) => r.format === f && r.rated_on === d).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)).pop();
      if (hit) last = hit.rating;
      return last;
    });
    return { key: f, label: FIDE_LABELS[f], color: slot(i), values };
  });
  return (
    <div className="mb-2">
      <LineChart height={180} ariaLabel="FIDE rating over time" labels={dates.map((d) => String(niceDate(d)))} series={series} legend={series.length > 1} />
    </div>
  );
};
