import React from 'react';
import { academyInitials } from '../lib/branding';
import { cx } from './ui';

/**
 * The academy's mark: four board squares, the academy's two initials on the dark ones (fix plan step 4).
 * The dark squares take the academy's accent, so the mark follows Settings → Academy → Colour.
 */
export const BoardMark: React.FC<{ name: string; size?: 'sm' | 'lg'; className?: string }> = ({ name, size = 'sm', className }) => {
  const [a, b = ''] = academyInitials(name).split('');
  const cell = size === 'lg' ? 'w-6 h-6 text-sm' : 'w-4 h-4 text-xs';
  const dark = 'bg-primary text-on-primary flex items-center justify-center font-semibold leading-none';
  const light = 'bg-primary-100';
  return (
    <span className={cx('inline-grid grid-cols-2 rounded-md overflow-hidden shrink-0 select-none', className)} aria-hidden>
      <span className={cx(cell, dark)}>{a}</span>
      <span className={cx(cell, light)} />
      <span className={cx(cell, light)} />
      <span className={cx(cell, dark)}>{b}</span>
    </span>
  );
};

/**
 * The academy's logo when one is set (Settings → Academy), otherwise the board mark. A wide logo keeps its shape
 * (fixed height, width up to a limit); if the picture cannot load, the board mark shows instead.
 */
export type MarkSize = 'sm' | 'md' | 'lg' | 'xl';
/** Logo heights (owner 2026-12-06: "it shows too small"): sm 32 px · md 40 px (phone top bar) · lg 56 px (menu) · xl 112 px (sign-in). */
const LOGO_SIZE: Record<MarkSize, string> = { sm: 'h-8 max-w-28', md: 'h-10 max-w-36', lg: 'h-14 max-w-52', xl: 'h-28 max-w-80' };
export const AcademyMark: React.FC<{ name: string; logo: string | null; size?: MarkSize; className?: string }> = ({ name, logo, size = 'sm', className }) => {
  const [failed, setFailed] = React.useState<string | null>(null);
  if (!logo || failed === logo) return <BoardMark name={name} size={size === 'sm' || size === 'md' ? 'sm' : 'lg'} className={className} />;
  return (
    <img
      src={logo}
      alt=""
      aria-hidden
      onError={() => setFailed(logo)}
      className={cx('shrink-0 object-contain rounded-md', LOGO_SIZE[size], className)}
    />
  );
};
