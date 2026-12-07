/** The settings of one check: optional name and date of the outside tournament, the cutoff date and the age rule. */
import React, { useEffect, useState } from 'react';
import { Button, Card, Field, Input, Select } from '../../components/ui';
import { isYmd, parseYmd } from '../../../shared/coachAttendance';
import { ELIGIBILITY_RULES, EligibilityRule, MONTH_NAMES, RULE_LABEL, ymdFromParts } from '../../../shared/ageSegregation';

export interface CheckSettings {
  name: string;
  date: string;
  cutoff: string;
  rule: EligibilityRule;
}

export const ConfigPanel: React.FC<{
  value: CheckSettings;
  today: string;
  changed: boolean;
  onChange: (patch: Partial<CheckSettings>) => void;
  onReset: () => void;
}> = ({ value, today, changed, onChange, onReset }) => {
  const cut = parseYmd(value.cutoff)!;
  const thisYear = parseYmd(today)!.y;
  const years = [...new Set([...Array.from({ length: 11 }, (_, i) => thisYear - 5 + i), cut.y])].sort((a, b) => a - b);
  const days = parseYmd(ymdFromParts(cut.y, cut.m, 31))!.d;
  const setCutoff = (y: number, m: number, d: number) => onChange({ cutoff: ymdFromParts(y, m, d) });

  // The date being typed is kept here; the page follows once it is a whole, real date
  const [dateText, setDateText] = useState(value.date);
  useEffect(() => setDateText(value.date), [value.date]);

  return (
    <Card className="mb-4 space-y-4">
      <fieldset>
        <legend className="text-xs font-medium text-fg mb-1">Cutoff date (as printed in the tournament brochure)</legend>
        <div className="flex flex-wrap gap-1.5">
          <Select aria-label="Cutoff day" className="w-16" value={cut.d} onChange={(e) => setCutoff(cut.y, cut.m, Number(e.target.value))}>
            {Array.from({ length: days }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </Select>
          <Select aria-label="Cutoff month" className="w-32" value={cut.m} onChange={(e) => setCutoff(cut.y, Number(e.target.value), cut.d)}>
            {MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </Select>
          <Select aria-label="Cutoff year" className="w-24" value={cut.y} onChange={(e) => setCutoff(Number(e.target.value), cut.m, cut.d)}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-xs font-medium text-fg mb-1">Age rule</legend>
        <div className="flex flex-wrap gap-1">
          {ELIGIBILITY_RULES.map((r) => (
            <Button key={r} size="sm" variant={value.rule === r ? 'primary' : 'secondary'} aria-pressed={value.rule === r} onClick={() => onChange({ rule: r })}>
              {RULE_LABEL[r]}
            </Button>
          ))}
        </div>
        <p className="text-xs text-fg-muted mt-1">
          {value.rule === 'exact'
            ? 'Under 10 means younger than 10 on the cutoff date.'
            : `Under 10 means born in ${cut.y - 10} or later (only the cutoff year counts).`}
        </p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2 max-w-2xl">
        <Field label="Tournament name (optional)" htmlFor="age-name">
          <Input id="age-name" value={value.name} maxLength={120} placeholder="Enter tournament name" onChange={(e) => onChange({ name: e.target.value })} />
        </Field>
        <Field label="Tournament date" htmlFor="age-date" hint="The cutoff date follows it until you pick one.">
          <Input
            id="age-date"
            type="date"
            value={dateText}
            onChange={(e) => {
              setDateText(e.target.value);
              if (isYmd(e.target.value) && e.target.value >= '1900-01-01') onChange({ date: e.target.value });
            }}
            onBlur={() => setDateText(value.date)}
          />
        </Field>
      </div>
      {changed && <Button size="sm" variant="ghost" onClick={onReset}>Start again from today</Button>}
    </Card>
  );
};
