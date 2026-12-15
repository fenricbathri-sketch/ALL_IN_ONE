/** Clevermate chart kit (UI_REDESIGN_PROMPT.md section 4). Plain SVG, tokens only, live tween, table view. */
export { SLOTS, slot, C, SEQ, compact, full, pct, niceTicks, useTween, useTweenNumber, useWidth } from './core';
export { ChartCard, LiveDot, Legend, TableView, ChartEmpty, Tip, TipRow } from './ChartCard';
export type { ChartTable } from './ChartCard';
export { BarChart } from './BarChart';
export type { BarDatum, BarSeries } from './BarChart';
export { LineChart } from './LineChart';
export type { LineSeries } from './LineChart';
export { Donut, SegmentedBar, Meter, MeterList, Gauge, Heatmap } from './Parts';
export type { Part } from './Parts';
export { OperationalDonutChart, SeatsDonut, FulfillmentDonut, CardFulfillment, RecoveryDonut } from './OperationalDonutChart';
export { StatTile, Sparkline, KpiRow } from './StatTile';
