import { useEffect } from 'react';

interface TelegramHapticFeedback {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged: () => void;
}

interface TelegramBackButton {
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
  };
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string) => void;
  HapticFeedback?: TelegramHapticFeedback;
  BackButton?: TelegramBackButton;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramMiniApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.setHeaderColor?.('#000000');
    tg.setBackgroundColor?.('#000000');
  } catch {
    // Browser preview without active Telegram bridge.
  }
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData ?? '';
}

export function getTelegramUserDisplay(fallbackName: string): {
  firstName: string;
  initials: string;
  photoUrl: string | null;
} {
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
  const firstName = tgUser?.first_name ?? fallbackName;
  const lastName = tgUser?.last_name ?? '';
  const letters = `${firstName.charAt(0)}${lastName.charAt(0) || firstName.charAt(1) || ''}`
    .trim()
    .toUpperCase();

  return {
    firstName,
    initials: letters || 'HW',
    photoUrl: tgUser?.photo_url ?? null,
  };
}

export const haptics = {
  light: (): void => {
    try {
      getTelegramWebApp()?.HapticFeedback?.impactOccurred('light');
    } catch {
      // No-op outside Telegram.
    }
  },
  medium: (): void => {
    try {
      getTelegramWebApp()?.HapticFeedback?.impactOccurred('medium');
    } catch {
      // No-op outside Telegram.
    }
  },
  select: (): void => {
    try {
      getTelegramWebApp()?.HapticFeedback?.selectionChanged();
    } catch {
      // No-op outside Telegram.
    }
  },
  success: (): void => {
    try {
      getTelegramWebApp()?.HapticFeedback?.notificationOccurred('success');
    } catch {
      // No-op outside Telegram.
    }
  },
};

export function openExternalLink(url: string): void {
  const tg = getTelegramWebApp();
  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function useTelegramBackButton(active: boolean, onBack: () => void): void {
  useEffect(() => {
    const bb = getTelegramWebApp()?.BackButton;
    if (!bb) return;
    if (active) {
      bb.show();
      bb.onClick(onBack);
    } else {
      bb.hide();
    }
    return () => {
      bb.offClick(onBack);
      if (active) bb.hide();
    };
  }, [active, onBack]);
}
