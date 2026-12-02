import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { subscribe, syncAll } from '../services/syncEngine';

export default function OfflineIndicator() {
  const { t } = useTranslation();
  const [state, setState] = useState({
    isOnline: navigator.onLine,
    isSyncing: false,
    pendingCount: 0
  });

  useEffect(() => {
    return subscribe(setState);
  }, []);

  // Online with nothing pending — don't render anything
  if (state.isOnline && state.pendingCount === 0 && !state.isSyncing) {
    return null;
  }

  // Syncing
  if (state.isSyncing) {
    return (
      <div className="rv-offline-indicator syncing" title={t('ui.offline.syncing')}>
        <i className="fas fa-sync fa-spin" />
        <span className="d-none d-md-inline ms-1">{t('ui.offline.syncShort')}</span>
      </div>
    );
  }

  // Online with pending mutations
  if (state.isOnline && state.pendingCount > 0) {
    return (
      <div
        className="rv-offline-indicator pending"
        title={t('ui.offline.pending', { n: state.pendingCount })}
        onClick={() => syncAll()}
        role="button"
      >
        <i className="fas fa-cloud-arrow-up" />
        <span className="rv-offline-badge">{state.pendingCount}</span>
      </div>
    );
  }

  // Offline
  return (
    <div className="rv-offline-indicator offline" title={t('ui.offline.offlineTitle')}>
      <i className="fas fa-wifi-slash" />
      <span className="d-none d-md-inline ms-1">{t('ui.offline.offline')}</span>
      {state.pendingCount > 0 && (
        <span className="rv-offline-badge">{state.pendingCount}</span>
      )}
    </div>
  );
}
