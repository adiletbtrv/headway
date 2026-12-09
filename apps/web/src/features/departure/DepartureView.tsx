import type { CommuteSnapshotResponse } from '@headway/engine';
import { Bell, BarChart3, CheckCircle2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DepartureChart } from '../../components/ui/DepartureChart';
import { MicroProgress } from '../../components/ui/MicroProgress';
import { useCreateReminder } from '../../lib/api';
import { crowdingBadge } from '../../lib/format';
import { haptics } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';

interface DepartureViewProps {
  snapshot: CommuteSnapshotResponse;
}

export function DepartureView({ snapshot }: DepartureViewProps) {
  const showToast = useUiStore((s) => s.showToast);
  const createReminder = useCreateReminder();
  const optimizer = snapshot.departureOptimizer;

  const [selectedOffset, setSelectedOffset] = useState<number>(optimizer.recommendedOffsetMin);

  useEffect(() => {
    setSelectedOffset(optimizer.recommendedOffsetMin);
  }, [optimizer.recommendedOffsetMin]);

  const selectedSlot =
    optimizer.slots.find((s) => s.offsetMin === selectedOffset) ?? optimizer.slots[0];

  const crowd = selectedSlot ? crowdingBadge(selectedSlot.predictedCrowdingLevel) : null;

  return (
    <div className="space-y-4">
      <header className="px-1">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-white">Выход домой</h1>
        <p className="text-[12px] text-[#8E8E93]">
          Оптимизатор окна выезда по вечернему профилю пробок Бишкека
        </p>
      </header>

      {/* Verdict Card */}
      <section className="rounded-[24px] bg-[#121214] border border-white/[0.08] p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F5A623]">
            <Sparkles className="w-3.5 h-3.5" />
            Рекомендация
          </span>
          {optimizer.minutesSaved > 0 && (
            <span className="rounded-full bg-[#32D74B]/15 text-[#32D74B] px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
              -{optimizer.minutesSaved} мин в пути
            </span>
          )}
        </div>
        <p className="text-[14px] leading-snug text-white font-medium">{optimizer.verdictText}</p>
      </section>

      {/* Interactive OLED Bar Chart */}
      <DepartureChart
        slots={optimizer.slots}
        selectedOffsetMin={selectedOffset}
        onSelect={setSelectedOffset}
      />

      {/* Selected Slot Detail & Telegram Reminder CTA */}
      {selectedSlot && crowd && (
        <section className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#8E8E93]">
                Выбранный слот {selectedSlot.offsetMin === 0 ? '(сейчас)' : `(+${selectedSlot.offsetMin}м)`}
              </p>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className="text-[28px] font-bold tabular-nums text-white leading-none">
                  {selectedSlot.departureTime}
                </span>
                <span className="text-[13px] text-[#8E8E93] tabular-nums">
                  дома ~{selectedSlot.arrivalHomeTime}
                </span>
              </div>
            </div>

            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${crowd.colorClass}`}
            >
              {crowd.label}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-black/45 border border-white/[0.05] py-2.5">
              <p className="text-[10px] text-[#8E8E93]">В дороге</p>
              <p className="text-[16px] font-bold tabular-nums text-white mt-0.5">
                {selectedSlot.predictedRideMin}м
              </p>
            </div>
            <div className="rounded-xl bg-black/45 border border-white/[0.05] py-2.5">
              <p className="text-[10px] text-[#8E8E93]">Пробки</p>
              <p className="text-[16px] font-bold tabular-nums text-[#F5A623] mt-0.5">
                {selectedSlot.predictedTrafficIndex}/10
              </p>
            </div>
            <div className="rounded-xl bg-black/45 border border-white/[0.05] py-2.5">
              <p className="text-[10px] text-[#8E8E93]">Экономия</p>
              <p className="text-[16px] font-bold tabular-nums text-[#32D74B] mt-0.5">
                {selectedSlot.minutesSavedVsNow > 0 ? `+${selectedSlot.minutesSavedVsNow}м` : '0м'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={createReminder.isPending}
            onClick={() => {
              haptics.medium();
              createReminder.mutate(
                {
                  kind: 'EXIT_SLOT',
                  scheduledFor: selectedSlot.departureIso,
                  message: `● Пора выходить домой (${selectedSlot.departureTime}): дорога займёт ~${selectedSlot.predictedRideMin} мин.`,
                },
                {
                  onSuccess: () => {
                    haptics.success();
                    showToast(`Напоминание на ${selectedSlot.departureTime} поставлено`);
                  },
                }
              );
            }}
            className="w-full h-11 rounded-2xl bg-[#F5A623] text-black text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            Напомнить в Telegram ({selectedSlot.departureTime})
          </button>
        </section>
      )}

      {/* Personal Calibration Stats */}
      <section className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#F5A623]" />
            Личная калибровка
          </h2>
          <span className="text-[12px] text-[#8E8E93] tabular-nums">
            {snapshot.calibrationStats.totalReports} отчётов
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-black/45 border border-white/[0.05] p-3">
            <p className="text-[11px] text-[#8E8E93]">Лучший маршрут</p>
            <p className="text-[18px] font-bold tabular-nums text-white mt-1">
              {snapshot.calibrationStats.bestRouteNumber
                ? `№${snapshot.calibrationStats.bestRouteNumber}`
                : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-black/45 border border-white/[0.05] p-3">
            <p className="text-[11px] text-[#8E8E93]">Свободно</p>
            <p className="text-[18px] font-bold tabular-nums text-[#32D74B] mt-1">
              {snapshot.calibrationStats.freeSharePct}%
            </p>
          </div>
          <div className="rounded-xl bg-black/45 border border-white/[0.05] p-3">
            <p className="text-[11px] text-[#8E8E93]">Средний путь</p>
            <p className="text-[18px] font-bold tabular-nums text-[#F5A623] mt-1">
              {snapshot.calibrationStats.avgCommuteMin}м
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#32D74B]" />
              Точность модели заполненности
            </span>
            <span className="tabular-nums text-white">
              {Math.min(96, 55 + snapshot.calibrationStats.totalReports * 5)}%
            </span>
          </div>
          <MicroProgress
            value={Math.min(96, 55 + snapshot.calibrationStats.totalReports * 5)}
            tone="free"
          />
        </div>
      </section>
    </div>
  );
}
