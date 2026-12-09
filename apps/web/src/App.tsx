import { ExternalLink } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { GlassDock } from './components/ui/GlassDock';
import { DashboardView } from './features/dashboard/DashboardView';
import { DepartureView } from './features/departure/DepartureView';
import { RadarView } from './features/radar/RadarView';
import { SettingsView } from './features/settings/SettingsView';
import { ApiError, useAppMeta, useCommuteSnapshot } from './lib/api';
import { useUiStore } from './store/ui-store';

export function App() {
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const directionOverride = useUiStore((s) => s.directionOverride);
  const oneOffTargetArrival = useUiStore((s) => s.oneOffTargetArrival);
  const toast = useUiStore((s) => s.toast);

  const { data: meta } = useAppMeta();
  const { data: snapshot, isLoading, isFetching, isError, error, refetch } = useCommuteSnapshot(
    directionOverride,
    oneOffTargetArrival
  );

  const isAuthGate = isError && error instanceof ApiError && error.status === 401;
  const botUsername = meta?.botUsername ?? 'headwaydev_bot';
  const telegramBotUrl = `https://t.me/${botUsername}`;

  if (isAuthGate) {
    return (
      <div className="min-h-dvh bg-black text-white flex items-center justify-center px-5">
        <div
          className="w-full max-w-[380px] rounded-[28px] border border-white/[0.10] p-6 space-y-5 text-center"
          style={{
            background:
              'linear-gradient(145deg, #25272C 0%, #15161A 52%, #0D0E10 100%)',
          }}
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-black/40 border border-white/[0.10] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F5A623]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#32D74B]" />
            Telegram Mini App
          </div>

          <div className="space-y-2">
            <h1 className="text-[28px] font-bold tracking-[-0.03em] text-white">Headway</h1>
            <p className="text-[14px] leading-relaxed text-[#A1A1AA]">
              Личный автопилот ежедневных поездок по Бишкеку работает внутри Telegram с защищённой
              авторизацией.
            </p>
          </div>

          <a
            href={telegramBotUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-12 rounded-2xl bg-[#F5A623] text-black text-[14px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            Открыть в Telegram
            <ExternalLink className="w-4 h-4" />
          </a>

          <p className="text-[11px] text-[#6E6E74]">@{botUsername}</p>
        </div>
      </div>
    );
  }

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
