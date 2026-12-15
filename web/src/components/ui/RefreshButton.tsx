/**
 * The Refresh button, the same on every page: a real reload of everything on screen (src/lib/refresh.ts), a spinning
 * icon until the new data is in, and no second request while one is running.
 * `also` loads what follows no live counter (audit history, a suggestion list, …).
 */
import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, ButtonProps } from './Button';
import { cx } from './cx';
import { refreshAll, useRefreshing } from '../../lib/refresh';

export const RefreshButton: React.FC<Omit<ButtonProps, 'onClick' | 'icon' | 'loading'> & { also?: () => unknown }> = ({ also, children = 'Refresh', size = 'sm', ...rest }) => {
  const busy = useRefreshing();
  const small = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  return (
    <Button
      {...rest}
      size={size}
      aria-label={size === 'icon' ? 'Refresh' : undefined}
      aria-busy={busy}
      disabled={rest.disabled || busy}
      title={rest.title ?? 'Load the latest data'}
      icon={<RefreshCw className={cx(small, busy && 'animate-spin')} aria-hidden />}
      onClick={() => void refreshAll(also)}
    >
      {size === 'icon' ? null : children}
    </Button>
  );
};
