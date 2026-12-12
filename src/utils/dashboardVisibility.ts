import { useEffect, useState, useCallback } from 'react';

const HIDE_DASHBOARD_STORAGE_KEY = 'gmeck_browser_hide_dashboard_v1';
const DASHBOARD_VISIBILITY_EVENT = 'gmeck-dashboard-visibility-changed';

export function getBrowserHideDashboard(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(HIDE_DASHBOARD_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBrowserHideDashboard(hidden: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HIDE_DASHBOARD_STORAGE_KEY, hidden ? 'true' : 'false');
    }
  } catch {
    // Ignore storage quota/private mode errors
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(DASHBOARD_VISIBILITY_EVENT, { detail: { hidden } })
    );
  }
}

export function useBrowserHideDashboard(): [boolean, (hidden: boolean) => void] {
  const [isHidden, setIsHiddenState] = useState<boolean>(() => getBrowserHideDashboard());

  useEffect(() => {
    const syncState = () => {
      setIsHiddenState(getBrowserHideDashboard());
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === HIDE_DASHBOARD_STORAGE_KEY) {
        syncState();
      }
    };

    window.addEventListener(DASHBOARD_VISIBILITY_EVENT, syncState);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DASHBOARD_VISIBILITY_EVENT, syncState);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setHidden = useCallback((nextHidden: boolean) => {
    setBrowserHideDashboard(nextHidden);
    setIsHiddenState(nextHidden);
  }, []);

  return [isHidden, setHidden];
}
