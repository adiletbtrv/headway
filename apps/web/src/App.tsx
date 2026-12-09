import { AnimatePresence, motion } from 'motion/react';
import { GlassDock } from './components/ui/GlassDock';
import { DashboardView } from './features/dashboard/DashboardView';
import { DepartureView } from './features/departure/DepartureView';
import { RadarView } from './features/radar/RadarView';
import { SettingsView } from './features/settings/SettingsView';
import { useCommuteSnapshot } from './lib/api';
import { useUiStore } from './store/ui-store';

export function App() {
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const directionOverride = useUiStore((s) => s.directionOverride);
  const oneOffTargetArrival = useUiStore((s) => s.oneOffTargetArrival);
  const toast = useUiStore((s) => s.toast);

  const { data: snapshot, isLoading, isFetching, isError, refetch } = useCommuteSnapshot(
    directionOverride,
    oneOffTargetArrival
  );

  return (
    <div className="min-h-dvh bg-black text-white">
      <main
        className="max-w-[430px] mx-auto px-4 pb-28"
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
      >
        {isLoading && !snapshot ? (
          <div className="space-y-3 animate-pulse" aria-busy="true">
            <div className="h-[200px] rounded-[28px] bg-[#121214]" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-[162px] rounded-[24px] bg-[#121214]" />
              <div className="h-[162px] rounded-[24px] bg-[#121214]" />
              <div className="h-[162px] rounded-[24px] bg-[#121214]" />
              <div className="h-[162px] rounded-[24px] bg-[#121214]" />
            </div>
          </div>
        ) : isError || !snapshot ? (
          <div className="rounded-[24px] bg-[#121214] border border-white/[0.08] p-6 text-center space-y-3 mt-6">
            <p className="text-[15px] font-semibold text-white">Нет связи с сервером Headway</p>
            <p className="text-[13px] text-[#8E8E93]">
              Проверьте подключение к API и попробуйте снова.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="h-10 px-5 rounded-full bg-[#F5A623] text-black text-[13px] font-semibold cursor-pointer"
            >
              Повторить
            </button>
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}
            >
              {activeTab === 'dashboard' && (
                <DashboardView snapshot={snapshot} isFetching={isFetching} />
              )}
              {activeTab === 'radar' && <RadarView snapshot={snapshot} isFetching={isFetching} />}
              {activeTab === 'departure' && <DepartureView snapshot={snapshot} />}
              {activeTab === 'settings' && <SettingsView snapshot={snapshot} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed top-4 inset-x-0 z-50 flex justify-center pointer-events-none px-4"
            role="status"
            aria-live="polite"
          >
            <div className="glass-surface rounded-full px-4 py-2 text-[13px] font-medium text-white shadow-[0_10px_30px_rgba(0,0,0,0.75)]">
              {toast}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <GlassDock activeTab={activeTab} onSelect={setActiveTab} />
    </div>
  );
}
