/**
 * Who should run this tournament? (owner 2026-12-24, docs/features/15_class_kind.md §7): any coach may, whatever level they teach, and the
 * one with the fewest classes of the month is asked first. Only a suggestion under the coach field: nothing is chosen for the admin, and
 * without an answer (an older engine, a date that is not complete yet) nothing is shown.
 */
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { displayCoachName } from '../../../shared/names';
import { engine, FreeCoach } from './engineApi';

export interface TournamentAsk { date: string; start_time: string; duration_minutes?: number; levels?: string; class_id?: string }

/** The free coaches, fewest classes first; [] while the date or time is missing. */
export function useFreeCoaches(ask: TournamentAsk | null): FreeCoach[] {
  const [free, setFree] = useState<FreeCoach[]>([]);
  const key = ask && /^\d{4}-\d{2}-\d{2}$/.test(ask.date) && ask.start_time ? JSON.stringify(ask) : '';
  useEffect(() => {
    setFree([]);
    if (!key) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      engine.tournamentCoaches(JSON.parse(key)).then((r) => !stale && setFree(r.coaches || [])).catch(() => undefined);
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [key]);
  return free;
}

export const SuggestedCoach: React.FC<{ suggestion?: FreeCoach; chosen?: string; onPick: (engineKey: string) => void }> = ({ suggestion, chosen, onPick }) => {
  if (!suggestion || suggestion.coach === chosen) return null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-fg-muted mt-1">
      Fewest classes this month and free then: {displayCoachName(suggestion.coach)} ({suggestion.classes})
      <Button size="sm" variant="ghost" type="button" onClick={() => onPick(suggestion.coach)}>Choose</Button>
    </span>
  );
};
