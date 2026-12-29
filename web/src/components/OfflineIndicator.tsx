import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { WifiOff, Wifi } from 'lucide-react';

/** In <body>, like the boxes, so it can be read above an open one too. Above the row of buttons at the bottom, and clicks go through it. */
const place = 'fixed bottom-20 right-4 z-[60] pointer-events-none flex items-center rounded-xl px-3.5 py-2 text-xs font-medium shadow-lg';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      setTimeout(() => setShowReconnected(false), 3000);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setShowReconnected(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !showReconnected) return null;

  if (showReconnected) {
    return createPortal(
      <div
        id="reconnected-banner"
        className={`${place} gap-2 bg-success-600 text-on-solid`}
      >
        <Wifi className="w-4 h-4" />
        <span>Connected back online. Data synced!</span>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      id="offline-banner"
      className={`${place} gap-2.5 bg-warning-600 text-on-warning`}
    >
      <WifiOff className="w-4 h-4" />
      <span>Offline Mode — Changes saved locally to device</span>
    </div>,
    document.body
  );
};
