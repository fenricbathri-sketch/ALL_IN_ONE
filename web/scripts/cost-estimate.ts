/**
 * npm run cost:estimate — the projected Railway bill for a month (optimisation pass 2026-12-14, budget guard).
 * Read-only: it only does arithmetic on the numbers you give it (from Railway → each service → Metrics, or the
 * baseline report docs/perf/BASELINE_2026-12-14.md). Nothing is sent anywhere.
 *
 *   npm run cost:estimate                                   (today's measured pattern)
 *   npm run cost:estimate -- --hours 8                      (both services awake 8 h a day)
 *   npm run cost:estimate -- --web-mb 100 --engine-mb 110 --web-hours 12 --engine-hours 4 --cpu 0.002 --egress-gb 0.2
 *
 * Prices (Railway, checked 2026-12-14): memory $10 per GB-month, CPU $20 per vCPU-month, egress $0.05 per GB.
 */
export const PRICES = { memoryGbMonth: 10, vcpuMonth: 20, egressGb: 0.05 };
export const TARGET = 0.5;
export const CEILING = 1.0;

export interface Usage {
  webMb: number; // average memory while awake
  engineMb: number;
  webHours: number; // hours awake per day
  engineHours: number;
  cpu: number; // average vCPU while awake (both services together)
  egressGb: number; // public egress per month
}

/** Defaults: memory measured 2026-12-14 (web ~100 MB, engine ~100 MB awake); ~1.2 h awake a day; tiny CPU and egress. */
export const DEFAULTS: Usage = { webMb: 100, engineMb: 100, webHours: 1.2, engineHours: 1.2, cpu: 0.003, egressGb: 0.1 };

export function estimate(u: Usage) {
  const share = (h: number) => Math.min(Math.max(h, 0), 24) / 24;
  const memory = (u.webMb / 1024) * share(u.webHours) * PRICES.memoryGbMonth + (u.engineMb / 1024) * share(u.engineHours) * PRICES.memoryGbMonth;
  const cpu = u.cpu * share(Math.max(u.webHours, u.engineHours)) * PRICES.vcpuMonth;
  const egress = u.egressGb * PRICES.egressGb;
  const total = memory + cpu + egress;
  const verdict = total <= TARGET ? 'within the $0.50 target' : total <= CEILING ? 'over the $0.50 target, under the $1.00 ceiling' : 'OVER the $1.00 ceiling';
  return { memory, cpu, egress, total, verdict };
}

export function parseArgs(argv: string[]): Usage {
  const u = { ...DEFAULTS };
  const num = (v: string | undefined, name: string) => {
    const n = Number(v);
    if (v === undefined || !Number.isFinite(n) || n < 0) throw new Error(`${name} needs a number ≥ 0`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    switch (a) {
      case '--web-mb': u.webMb = num(v, a); i++; break;
      case '--engine-mb': u.engineMb = num(v, a); i++; break;
      case '--web-hours': u.webHours = num(v, a); i++; break;
      case '--engine-hours': u.engineHours = num(v, a); i++; break;
      case '--hours': u.webHours = u.engineHours = num(v, a); i++; break;
      case '--cpu': u.cpu = num(v, a); i++; break;
      case '--egress-gb': u.egressGb = num(v, a); i++; break;
      default: throw new Error(`Unknown option ${a}. Options: --web-mb --engine-mb --web-hours --engine-hours --hours --cpu --egress-gb`);
    }
  }
  return u;
}

const isMain = process.argv[1] && /cost-estimate\.ts$/.test(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  try {
    const u = parseArgs(process.argv.slice(2));
    const r = estimate(u);
    const $ = (n: number) => `$${n.toFixed(2)}`;
    console.log(`Web:    ${u.webMb} MB awake ${u.webHours} h/day`);
    console.log(`Engine: ${u.engineMb} MB awake ${u.engineHours} h/day`);
    console.log(`CPU ${u.cpu} vCPU while awake · public egress ${u.egressGb} GB/month`);
    console.log(`Memory ${$(r.memory)} + CPU ${$(r.cpu)} + egress ${$(r.egress)} = ${$(r.total)} a month: ${r.verdict}.`);
    if (r.total > TARGET) console.log('Checklist: docs/DEPLOYMENT.md → "Keeping the Railway bill under $0.50".');
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
