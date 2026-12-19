import type { Direction } from '@headway/engine';
import { create } from 'zustand';

export type NavTab = 'dashboard' | 'radar' | 'departure' | 'settings';

export type ActiveSheet =
  | null
  | 'bus'
  | 'stops'
  | 'traffic'
  | 'budget'
  | 'delay'
  | 'simulator'
  | 'oneoff'
  | 'settings-places'
  | 'settings-schedule'
  | 'settings-routines'
  | 'settings-stops'
  | 'settings-providers'
  | 'settings-notifications';

interface UiStoreState {
  activeTab: NavTab;
  directionOverride: Direction | undefined;
  activeSheet: ActiveSheet;
  oneOffTargetArrival: string | null;
  toast: string | null;
  setActiveTab: (tab: NavTab) => void;
  setDirectionOverride: (dir: Direction | undefined) => void;
  openSheet: (sheet: ActiveSheet) => void;
  closeSheet: () => void;
  setOneOffTargetArrival: (hhmm: string | null) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiStoreState>((set) => ({
  activeTab: 'dashboard',
  directionOverride: undefined,
  activeSheet: null,
  oneOffTargetArrival: null,
  toast: null,
  setActiveTab: (activeTab) => set({ activeTab }),
  setDirectionOverride: (directionOverride) => set({ directionOverride }),
  openSheet: (activeSheet) => set({ activeSheet }),
  closeSheet: () => set({ activeSheet: null }),
  setOneOffTargetArrival: (oneOffTargetArrival) => set({ oneOffTargetArrival }),
  showToast: (toast) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast });
    toastTimer = setTimeout(() => {
      set({ toast: null });
      toastTimer = null;
    }, 2600);
  },
  clearToast: () => set({ toast: null }),
}));
