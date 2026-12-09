import type { CommuteSnapshotResponse, DayPhase, SimulatorScenario } from '@headway/engine';
import { Check, Clock, ExternalLink, Navigation, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import {
  useShiftDelay,
  useTripAction,
  useUpdateSettings,
} from '../../lib/api';
import {
  catchStatusLabel,
  crowdingBadge,
  phaseLabel,
  scenarioLabel,
  trafficTrendLabel,
} from '../../lib/format';
import { haptics, openExternalLink } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';

interface DashboardSheetsProps {
  snapshot: CommuteSnapshotResponse;
}

const ALL_PHASES: (DayPhase | null)[] = [
  null,
  'NIGHT_PREP',
  'MORNING_COUNTDOWN',
  'ON_THE_WAY',
  'AT_COLLEGE_EXIT',
  'DAY_OFF',
];

const ALL_SCENARIOS: SimulatorScenario[] = [
  'BUS_BUNCHING',
  'NORMAL_MORNING',
  'SNOW_TRAFFIC_JAM',
  'EVENING_PEAK',
];

export function DashboardSheets({ snapshot }: DashboardSheetsProps) {
  const activeSheet = useUiStore((s) => s.activeSheet);
  const closeSheet = useUiStore((s) => s.closeSheet);
  const showToast = useUiStore((s) => s.showToast);
  const oneOffTargetArrival = useUiStore((s) => s.oneOffTargetArrival);
  const setOneOffTargetArrival = useUiStore((s) => s.setOneOffTargetArrival);

  const shiftDelay = useShiftDelay();
  const tripAction = useTripAction();
  const updateSettings = useUpdateSettings();

  const [customArrival, setCustomArrival] = useState(oneOffTargetArrival ?? '10:30');

  const allOptions = [
    ...(snapshot.bestOption ? [snapshot.bestOption] : []),
    ...snapshot.alternatives,
  ];

  return (
    <>
      {/* Bus & Alternatives Sheet */}
      <BottomSheet
        open={activeSheet === 'bus'}
        onClose={closeSheet}
        title="Автобусы и альтернативы"
        subtitle="Сортировка по времени до двери, интервалу и заполненности"
      >
        <div className="space-y-2.5">
          {allOptions.length === 0 ? (
            <p className="text-[14px] text-[#8E8E93] py-4 text-center">
              Нет ближайших рейсов по выбранным остановкам.
            </p>
          ) : (
            allOptions.map((opt, idx) => {
              const crowd = crowdingBadge(opt.crowdingLevel);
              const catchInfo = catchStatusLabel(opt.catchStatus);
              return (
                <div
                  key={opt.vehicleKey}
                  className={`rounded-[20px] p-3.5 border ${
                    idx === 0
                      ? 'bg-white/[0.06] border-[#F5A623]/40'
                      : 'bg-[#1B1B1F] border-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[18px] font-bold tabular-nums text-white">
                        №{opt.routeNumber}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${crowd.colorClass}`}
                      >
                        {crowd.label}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${catchInfo.className}`}
                      >
                        {catchInfo.label}
                      </span>
                    </div>
                    <span className="text-[15px] font-semibold tabular-nums text-[#F5A623]">
                      через {Math.round(opt.etaMinutes)}м
                    </span>
                  </div>
                  <p className="text-[13px] text-[#8E8E93] mt-1.5">
                    {opt.stopName} · интервал{' '}
                    {opt.headwayGapMin !== null ? `${opt.headwayGapMin}м` : 'н/д'} · прибытие ~
                    {opt.predictedArrivalTime}
                  </p>
                  {idx === 0 && (
                    <p className="text-[12px] text-white/85 mt-2 leading-snug">{opt.reasonText}</p>
                  )}
                </div>
              );
            })
          )}

          <button
            type="button"
            onClick={() => {
              haptics.medium();
              openExternalLink(snapshot.yandexGoUrl);
            }}
            className="w-full mt-2 h-12 rounded-2xl bg-[#1F1F24] border border-white/[0.08] text-white text-[14px] font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 text-[#F5A623]" />
            Открыть маршрут в Яндекс Go
          </button>
        </div>
      </BottomSheet>

      {/* Stops Comparison Sheet */}
      <BottomSheet
        open={activeSheet === 'stops'}
        onClose={closeSheet}
        title="Сравнение остановок"
        subtitle="Рейтинг учитывает путь пешком, число маршрутов и риск опоздания"
      >
        <div className="space-y-2.5">
          {snapshot.rankedStops.map((entry, idx) => (
            <div
              key={entry.stop.id}
              className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/[0.1] text-white">
                    #{idx + 1}
                  </span>
                  <span className="text-[15px] font-semibold text-white truncate">
                    {entry.stop.name}
                  </span>
                </div>
                <span className="text-[13px] font-bold tabular-nums text-[#F5A623]">
                  {entry.score}/100
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px] text-[#8E8E93] mt-2">
                <span>Пешком: {entry.adjustedWalkMin} мин</span>
                <span>Маршруты: {entry.stop.routeNumbers.join(', ')}</span>
              </div>
              {entry.bestOption && (
                <p className="text-[12px] text-white/80 mt-1.5 tabular-nums">
                  Лучший: №{entry.bestOption.routeNumber} через{' '}
                  {Math.round(entry.bestOption.etaMinutes)}м (до цели ~
                  {Math.round(entry.bestOption.doorToDoorMin)}м)
                </p>
              )}
            </div>
          ))}
        </div>
      </BottomSheet>

      {/* Traffic Breakdown Sheet */}
      <BottomSheet
        open={activeSheet === 'traffic'}
        onClose={closeSheet}
        title="Пробки и прогноз пути"
        subtitle={`Источник: ${snapshot.traffic.source === 'live' ? '2GIS Live' : 'Историческая модель Бишкека'}`}
      >
        <div className="space-y-3">
          <div className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] p-4 flex items-center justify-between">
            <div>
              <p className="text-[12px] text-[#8E8E93]">Текущий индекс</p>
              <p className="text-[32px] font-bold tabular-nums text-white leading-tight">
                {snapshot.traffic.index}/10
              </p>
            </div>
            <div className="text-right">
              <p className="text-[12px] text-[#8E8E93]">Тренд</p>
              <p className="text-[15px] font-semibold text-[#F5A623]">
                {trafficTrendLabel(snapshot.traffic.trend)}
              </p>
              <p className="text-[12px] text-[#8E8E93] mt-0.5 tabular-nums">
                В пути ~{snapshot.traffic.forecastRideMin} мин
              </p>
            </div>
          </div>

          <div className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] p-4 space-y-2">
            <p className="text-[13px] font-semibold text-white">Динамика на ближайшие 90 мин</p>
            <div className="grid grid-cols-3 gap-2">
              {snapshot.departureOptimizer.slots.slice(0, 6).map((slot) => (
                <div
                  key={slot.offsetMin}
                  className="rounded-xl bg-black/40 border border-white/[0.05] p-2.5 text-center"
                >
                  <p className="text-[11px] text-[#8E8E93] tabular-nums">{slot.departureTime}</p>
                  <p className="text-[16px] font-bold tabular-nums text-white mt-0.5">
                    {slot.predictedTrafficIndex}/10
                  </p>
                  <p className="text-[11px] text-[#F5A623] tabular-nums">
                    {slot.predictedRideMin}м
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Time Budget Breakdown Sheet */}
      <BottomSheet
        open={activeSheet === 'budget'}
        onClose={closeSheet}
        title="Погода и расчёт времени"
        subtitle={`${snapshot.weather.tempC}°C · ${snapshot.weather.descriptionRu} · ветер ${snapshot.weather.windKmh} км/ч`}
      >
        {snapshot.wakeUpPlan ? (
          <div className="space-y-3">
            <div className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#8E8E93]">Будильник</p>
                <p className="text-[28px] font-bold tabular-nums text-white">
                  {snapshot.wakeUpPlan.alarmTime}
                </p>
              </div>
              <div className="text-center">
                <p className="text-[11px] uppercase tracking-wider text-[#8E8E93]">Выход</p>
                <p className="text-[22px] font-semibold tabular-nums text-[#F5A623]">
                  {snapshot.wakeUpPlan.plannedLeaveTime}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wider text-[#8E8E93]">Начало пары</p>
                <p className="text-[22px] font-semibold tabular-nums text-white">
                  {snapshot.wakeUpPlan.targetClassTime}
                </p>
              </div>
            </div>

            <div className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] divide-y divide-white/[0.06]">
              {snapshot.wakeUpPlan.breakdown.map((item) => (
                <div key={item.key} className="px-4 py-3 flex items-center justify-between">
                  <span className="text-[14px] text-white/90">{item.labelRu}</span>
                  <span className="text-[14px] font-semibold tabular-nums text-[#F5A623]">
                    {item.minutes} мин
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[14px] text-[#8E8E93] py-4 text-center">
            На выбранный день расписание не задано.
          </p>
        )}
      </BottomSheet>

      {/* Running Late Delay Shift Sheet */}
      <BottomSheet
        open={activeSheet === 'delay'}
        onClose={closeSheet}
        title="Задержался — пересчитать выход"
        subtitle="Сдвигает окно посадки и сразу показывает ближайший реальный автобус"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {[0, 5, 10, 15].map((min) => {
              const active = snapshot.delayOffsetMin === min;
              return (
                <button
                  key={min}
                  type="button"
                  disabled={shiftDelay.isPending}
                  onClick={() => {
                    haptics.medium();
                    shiftDelay.mutate(min, {
                      onSuccess: () => {
                        showToast(min === 0 ? 'Сдвиг сброшен' : `Выход сдвинут на +${min} мин`);
                        closeSheet();
                      },
                    });
                  }}
                  className={`h-14 rounded-2xl border text-[15px] font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-[#F5A623] text-black border-[#F5A623]'
                      : 'bg-[#1B1B1F] text-white border-white/[0.08] hover:bg-[#24242A]'
                  }`}
                >
                  {min === 0 ? 'Сброс' : `+${min}м`}
                </button>
              );
            })}
          </div>

          {snapshot.bestOption && (
            <div className="rounded-[20px] bg-[#1B1B1F] border border-white/[0.06] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold text-white">
                  Автобус №{snapshot.bestOption.routeNumber} · {snapshot.bestOption.stopName}
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-[#F5A623]">
                  ~{snapshot.bestOption.predictedArrivalTime}
                </span>
              </div>
              {snapshot.bestOption.isLate && (
                <p className="text-[12px] text-[#FF453A]">
                  Риск опоздания на {snapshot.bestOption.lateByMin} мин. Можно переключиться на
                  Яндекс Go.
                </p>
              )}
            </div>
          )}

          {snapshot.phase === 'ON_THE_WAY' && snapshot.bestOption && (
            <button
              type="button"
              onClick={() => {
                haptics.medium();
                tripAction.mutate(
                  { action: 'SKIP_BUS', vehicleKey: snapshot.bestOption?.vehicleKey },
                  {
                    onSuccess: () => {
                      showToast('План Б: подобран следующий рейс');
                      closeSheet();
                    },
                  }
                );
              }}
              className="w-full h-12 rounded-2xl bg-[#FF453A]/15 border border-[#FF453A]/35 text-[#FF453A] text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
              Пропустил / битком — План Б
            </button>
          )}
        </div>
      </BottomSheet>

      {/* Quick Simulator & Phase Switcher Sheet */}
      <BottomSheet
        open={activeSheet === 'simulator'}
        onClose={closeSheet}
        title="Симулятор и фаза дня"
        subtitle="Переключайте фазу дня и дорожный сценарий для мгновенной проверки"
      >
        <div className="space-y-4">
          <div>
            <p className="text-[12px] font-medium text-[#8E8E93] mb-2">Фаза дня</p>
            <div className="grid grid-cols-3 gap-2">
              {ALL_PHASES.map((phase) => {
                const active = snapshot.user.phaseOverride === phase;
                return (
                  <button
                    key={phase ?? 'auto'}
                    type="button"
                    onClick={() => {
                      haptics.select();
                      updateSettings.mutate(
                        { phaseOverride: phase },
                        {
                          onSuccess: () => showToast(`Фаза: ${phaseLabel(phase)}`),
                        }
                      );
                    }}
                    className={`h-10 rounded-xl border text-[13px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-black border-white'
                        : 'bg-[#1B1B1F] text-white/90 border-white/[0.08]'
                    }`}
                  >
                    {phaseLabel(phase)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[#8E8E93] mb-2">Сценарий Бишкека</p>
            <div className="space-y-2">
              {ALL_SCENARIOS.map((sc) => {
                const active = snapshot.user.simulatorScenario === sc;
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => {
                      haptics.select();
                      updateSettings.mutate(
                        { simulatorScenario: sc },
                        { onSuccess: () => showToast(`Сценарий: ${scenarioLabel(sc)}`) }
                      );
                    }}
                    className={`w-full px-3.5 py-3 rounded-2xl border flex items-center justify-between text-[14px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.10] border-[#F5A623]/50 text-white'
                        : 'bg-[#1B1B1F] border-white/[0.06] text-white/85'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#F5A623]" />
                      {scenarioLabel(sc)}
                    </span>
                    {active && <Check className="w-4 h-4 text-[#F5A623]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* One-Off Trip Sheet (DAY_OFF) */}
      <BottomSheet
        open={activeSheet === 'oneoff'}
        onClose={closeSheet}
        title="Разовая поездка"
        subtitle="Укажите желаемое время прибытия — Headway рассчитает выход и автобус"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.08] p-4 flex items-center justify-between">
            <span className="text-[14px] text-white/90 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#F5A623]" />
              Нужно быть на месте в
            </span>
            <input
              type="time"
              value={customArrival}
              onChange={(e) => setCustomArrival(e.target.value)}
              className="bg-black border border-white/[0.14] rounded-xl px-3 py-1.5 text-[16px] font-semibold tabular-nums text-white"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                haptics.medium();
                setOneOffTargetArrival(customArrival);
                showToast(`Расчёт к ${customArrival}`);
                closeSheet();
              }}
              className="flex-1 h-12 rounded-2xl bg-[#F5A623] text-black text-[14px] font-semibold active:scale-[0.98] cursor-pointer"
            >
              Рассчитать поездку
            </button>
            {oneOffTargetArrival && (
              <button
                type="button"
                onClick={() => {
                  setOneOffTargetArrival(null);
                  closeSheet();
                }}
                className="px-4 h-12 rounded-2xl bg-[#1B1B1F] border border-white/[0.08] text-white/80 text-[13px] font-medium cursor-pointer"
              >
                Сброс
              </button>
            )}
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
