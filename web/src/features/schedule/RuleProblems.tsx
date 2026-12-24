/**
 * Rule-violation dialog (M2.18): hard / soft counts, the rule, the reason and the exact values; rules that can never
 * be overridden block saving; the rest need a kind (Rule exception · Compensation · Manual change) and a reason, and the
 * class is then marked Changed (applies to this date only). A second class of a student that day at another time and mixed batch types ask for the reason too
 * (owner 2026-12-24, Q134); a person in two classes at one time, or a class on a break day, stays blocked.
 */
import React from 'react';
import { AlertTriangle, Ban } from 'lucide-react';
import { Alert, Badge, Field, Textarea, cx } from '../../components/ui';
import type { Checked, OverCount } from './changes';
import { displayStudentName } from '../../../shared/names';
import { EXCEPTION_KINDS, ExceptionKind } from './actionCenter/FixPreview';
import { isBlocking, isHard, violationText, violationTitle } from './shared';

export interface Override {
  subtype: ExceptionKind;
  reason: string;
}

/** "13 of 12": the admin may add a class above the month's count; the page only says so before it is saved (owner 2026-12-21). */
export const OverCountNote: React.FC<{ over?: OverCount[] }> = ({ over = [] }) => (over.length ? (
  <Alert tone="warning">
    <p className="font-medium">More than the month's class count</p>
    <ul className="text-sm">{over.map((o) => <li key={o.student_id}>{displayStudentName(o.name)} will have {o.will_have} of {o.of} classes.</li>)}</ul>
    <p className="text-xs mt-1">You can still save it. It counts as an ordinary class of this month only.</p>
  </Alert>
) : null);

export const RuleProblems: React.FC<{
  checked: Checked;
  override: Override;
  onOverride: (o: Override) => void;
}> = ({ checked, override, onOverride }) => {
  const { violations } = checked;
  if (violations.length === 0) return <div className="space-y-3"><Alert tone="success">All scheduling rules pass.</Alert><OverCountNote over={checked.overCount} /></div>;
  const hard = violations.filter(isHard).length;
  return (
    <div className="space-y-3">
      <OverCountNote over={checked.overCount} />
      <Alert tone={checked.blocked ? 'danger' : 'warning'}>
        <div className="flex flex-wrap items-center gap-2 font-medium mb-1">
          {checked.blocked ? <Ban className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {checked.blocked ? 'This change breaks a rule that can never be overridden.' : 'Rule problems — saving marks this class Changed (this date only).'}
          <Badge tone="danger">{hard} hard</Badge>
          <Badge tone="warning">{violations.length - hard} soft</Badge>
        </div>
        <ul className="space-y-1.5">
          {violations.map((v, i) => (
            <li key={i} className="text-sm">
              <span className={cx('font-medium', isBlocking(v) && 'text-danger-800')}>{violationTitle(v)}</span>
              {isBlocking(v) && <Badge tone="danger" className="ml-1">Never overridable</Badge>}
              {v.pre_existing && <Badge className="ml-1">Already like this</Badge>}
              <div className="text-xs">{violationText(v)}</div>
            </li>
          ))}
        </ul>
      </Alert>
      {!checked.blocked && checked.needsReason && (
        <div className="space-y-2">
          <div role="radiogroup" aria-label="Kind of exception" className="flex flex-wrap gap-1.5">
            {EXCEPTION_KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={override.subtype === k.id} title={k.desc} onClick={() => onOverride({ ...override, subtype: k.id })}
                className={cx('h-8 px-3 rounded-md border text-xs font-medium cursor-pointer', override.subtype === k.id ? 'bg-primary text-on-primary border-primary' : 'bg-surface border-border')}>
                {k.label}
              </button>
            ))}
          </div>
          <Field label="Reason (required)" htmlFor="rp-reason" required>
            <Textarea id="rp-reason" rows={2} value={override.reason} onChange={(e) => onOverride({ ...override, reason: e.target.value })} placeholder="Why this exception is approved" />
          </Field>
        </div>
      )}
    </div>
  );
};
