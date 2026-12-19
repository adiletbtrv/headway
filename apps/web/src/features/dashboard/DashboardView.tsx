import type { CommuteSnapshotResponse, CrowdingLevel } from '@headway/engine';
import {
  Activity,
  Bell,
  Bus,
  Check,
  ChevronRight,
  Clock,
  Cloud,
  CloudRain,
  CloudSnow,
  ExternalLink,
  Map as MapIcon,
  Navigation,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { HeadwayLogo } from '../../components/ui/HeadwayLogo';
import { LiveTransitMap } from '../../components/ui/LiveTransitMap';
import {
  useCreateReminder,
  useLockAlarm,
  useShiftDelay,
  useSubmitFeedback,
  useToggleRoutine,
  useTripAction,
} from '../../lib/api';
import { crowdingBadge, findNextClassDay, pluralRu, trafficTrendLabel } from '../../lib/format';
import { haptics, openExternalLink } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';
import { DashboardSheets } from './DashboardSheets';

interface DashboardViewProps {
  snapshot: CommuteSnapshotResponse;
  isFetching: boolean;
}

export function DashboardView({ snapshot }: DashboardViewProps) {
  const openSheet = useUiStore((s) => s.openSheet);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const showToast = useUiStore((s) => s.showToast);
  const directionOverride = useUiStore((s) => s.directionOverride);
  const setDirectionOverride = useUiStore((s) => s.setDirectionOverride);
  const oneOffTargetArrival = useUiStore((s) => s.oneOffTargetArrival);

  const toggleRoutine = useToggleRoutine();
  const lockAlarm = useLockAlarm();
  const shiftDelay = useShiftDelay();
  const tripAction = useTripAction();
  const submitFeedback = useSubmitFeedback();
  const createReminder = useCreateReminder();

  const [showFeedbackPrompt, setShowFeedbackPrompt] = useState(false);
  const [selectedExitOffset, setSelectedExitOffset] = useState<number | null>(null);

  const best = snapshot.bestOption;
  const plan = snapshot.wakeUpPlan;
  const currentDirection = directionOverride ?? snapshot.direction;
  const liveCount = (snapshot.liveVehicles ?? []).length;
  const trackedOnlineCount = (snapshot.liveVehicles ?? []).filter((v) => v.isTrackedRoute).length;

  const activeExitSlot =
    snapshot.departureOptimizer.slots.find((s) => s.offsetMin === selectedExitOffset) ??
    snapshot.departureOptimizer.slots.find((s) => s.isRecommended) ??
    snapshot.departureOptimizer.slots[0];

  const todayDow = new Date(snapshot.generatedAt).getDay();
  const nextClass = findNextClassDay(snapshot.schedule, todayDow);

  // Build plain-Russian primary headline and subtitle for each phase of the day.
  let headline = 'Выходи сейчас';
  let subtitle = 'Проверяем ближайшие автобусы';

  if (snapshot.phase === 'MORNING_COUNTDOWN') {
    if (best) {
      headline =
        best.liveLeaveInMin <= 0
          ? 'Пора выходить'
          : `Выходи через ${Math.ceil(best.liveLeaveInMin)} мин`;
      subtitle = `Автобус №${best.routeNumber} от «${best.stopName}»${
        plan ? ` · к паре в ${plan.targetClassTime}` : ''
      }`;
    } else if (plan) {
      headline = `Выход в ${plan.plannedLeaveTime}`;
      subtitle = `Первая пара в ${plan.targetClassTime} · пешком ${plan.adjustedWalkMin} мин`;
    }
  } else if (snapshot.phase === 'NIGHT_PREP') {
    headline = plan ? `Будильник на ${plan.alarmTime}` : 'Завтра пар нет';
    subtitle = plan
      ? `Выход из дома в ${plan.plannedLeaveTime} · первая пара в ${plan.targetClassTime}`
      : 'Можно выспаться — автопилот на паузе';
  } else if (snapshot.phase === 'ON_THE_WAY') {
    headline = best ? `Приедешь к ${best.predictedArrivalTime}` : 'Ты в пути';
    subtitle = best
      ? `Автобус №${best.routeNumber} · осталось ~${Math.round(best.doorToDoorMin)} мин`
      : 'Хорошей дороги';
  } else if (snapshot.phase === 'AT_COLLEGE_EXIT') {
    const dep = activeExitSlot?.departureTime ?? snapshot.departureOptimizer.recommendedDepartureTime;
    const saved = activeExitSlot?.minutesSavedVsNow ?? snapshot.departureOptimizer.minutesSaved;
    headline = `Выезжай в ${dep}`;
    subtitle =
      saved > 0
        ? `Сэкономишь ${saved} мин в пробке · дома ~${activeExitSlot?.arrivalHomeTime ?? ''}`
        : `Дома примерно к ${activeExitSlot?.arrivalHomeTime ?? ''}`;
  } else if (snapshot.phase === 'DAY_OFF') {
    headline = oneOffTargetArrival && plan ? `Выход в ${plan.plannedLeaveTime}` : 'Сегодня пар нет';
    subtitle = oneOffTargetArrival
      ? `Чтобы успеть к ${oneOffTargetArrival}`
      : nextClass
        ? `Ближайшая учёба: ${nextClass.dayName}, ${nextClass.firstClassTime}`
        : 'Настрой расписание в профиле';
  }

  const busCrowd = best ? crowdingBadge(best.crowdingLevel) : null;
  const weatherBuffer = plan?.weatherBufferMin ?? (snapshot.weather.isSnowOrIce ? 13 : 0);
  const WeatherIcon = snapshot.weather.isSnowOrIce
    ? CloudSnow
    : snapshot.weather.precipitationMm > 0.2
      ? CloudRain
      : snapshot.weather.condition === 'CLOUDY'
        ? Cloud
        : Sun;

  const handleFeedback = (level: CrowdingLevel) => {
    if (!best) return;
    haptics.success();
    submitFeedback.mutate(
      { routeNumber: best.routeNumber, stopId: best.stopId, crowdingLevel: level },
      {
        onSuccess: () => {
          setShowFeedbackPrompt(false);
          showToast('Спасибо, учту на будущее');
        },
      }
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Clean Top Bar: Brand + Clear Direction Switcher */}
      <header className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
        <div className="flex items-center gap-2">
          <HeadwayLogo variant="mark" size={22} />
          <span className="text-[19px] font-bold tracking-[-0.02em] text-white">Headway</span>
        </div>

        <div className="rounded-full bg-[#121214] border border-white/[0.08] p-0.5 flex items-center">
          {(
            [
              { id: 'TO_COLLEGE', label: 'В колледж' },
              { id: 'TO_HOME', label: 'Домой' },
            ] as const
          ).map((item) => {
            const active = currentDirection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (active) return;
                  haptics.select();
                  setDirectionOverride(item.id);
                }}
                className={`h-8 px-3 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                  active ? 'bg-white text-black' : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Primary Decision Card — one clear answer and obvious next actions */}
      <section
        className="rounded-[26px] border border-white/[0.09] p-5 space-y-4"
        style={{
          background:
            'linear-gradient(155deg, #1E2026 0%, #141519 52%, #0E0F12 100%)',
        }}
        aria-label="Главное решение на сейчас"
      >
        <div className="space-y-1.5">
          <h1 className="text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-white tabular-nums">
            {headline}
          </h1>
          <p className="text-[14px] leading-snug text-[#B4B6BD]">{subtitle}</p>
        </div>

        {/* Phase-specific human actions */}
        {snapshot.phase === 'MORNING_COUNTDOWN' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  haptics.medium();
                  tripAction.mutate(
                    { action: 'START' },
                    { onSuccess: () => showToast('Хорошей дороги') }
                  );
                }}
                className="flex-1 h-11 rounded-2xl bg-white text-black text-[14px] font-semibold active:scale-[0.98] transition-transform cursor-pointer"
              >
                Я вышел
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.light();
                  openSheet('delay');
                }}
                className="h-11 px-4 rounded-2xl bg-white/[0.08] border border-white/[0.08] text-white text-[13px] font-semibold active:scale-[0.98] transition-transform cursor-pointer"
              >
                {snapshot.delayOffsetMin > 0 ? `+${snapshot.delayOffsetMin} мин` : 'Опаздываю'}
              </button>
            </div>
            {snapshot.delayOffsetMin > 0 && (
              <div className="flex items-center justify-between text-[12px] text-[#F5A623] px-0.5">
                <span>Учтён сдвиг +{snapshot.delayOffsetMin} мин</span>
                <button
                  type="button"
                  onClick={() => {
                    haptics.light();
                    shiftDelay.mutate(0);
                  }}
                  className="underline cursor-pointer"
                >
                  Сбросить
                </button>
              </div>
            )}
          </div>
        )}

        {snapshot.phase === 'NIGHT_PREP' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-[12px] text-[#8E8E93]">Что сделаешь утром?</p>
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
                {snapshot.routineModules.map((mod) => (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      haptics.light();
                      toggleRoutine.mutate({ moduleId: mod.id, isEnabled: !mod.isEnabled });
                    }}
                    className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium border transition-colors active:scale-95 cursor-pointer flex items-center gap-1.5 ${
                      mod.isEnabled
                        ? 'bg-white text-black border-white'
                        : 'bg-black/40 text-[#C8CBD1] border-white/[0.10]'
                    }`}
                  >
                    <span>{mod.title}</span>
                    {mod.durationMin > 0 && (
                      <span
                        className={`tabular-nums text-[12px] ${
                          mod.isEnabled ? 'text-black/65' : 'text-[#F5A623]'
                        }`}
                      >
                        +{mod.durationMin}м
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {plan && (
              <button
                type="button"
                disabled={lockAlarm.isPending}
                onClick={() => {
                  haptics.medium();
                  lockAlarm.mutate(undefined, {
                    onSuccess: (res) => {
                      haptics.success();
                      showToast(
                        res.alarmLocked
                          ? `Будильник на ${res.alarmTime ?? ''} сохранён`
                          : 'Фиксация снята'
                      );
                    },
                  });
                }}
                className={`w-full h-11 rounded-2xl text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer ${
                  snapshot.alarmLocked
                    ? 'bg-[#32D74B]/16 border border-[#32D74B]/35 text-[#32D74B]'
                    : 'bg-white text-black'
                }`}
              >
                {snapshot.alarmLocked ? (
                  <>
                    <Check className="w-4 h-4" />
                    Будильник на {plan.alarmTime} подтверждён
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4" />
                    Подтвердить будильник на {plan.alarmTime}
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {snapshot.phase === 'ON_THE_WAY' && (
          <div className="space-y-3">
            {!showFeedbackPrompt ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    haptics.success();
                    setShowFeedbackPrompt(true);
                    tripAction.mutate({ action: 'ARRIVE' });
                  }}
                  className="flex-1 h-11 rounded-2xl bg-white text-black text-[14px] font-semibold active:scale-[0.98] cursor-pointer"
                >
                  Я на месте
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.medium();
                    tripAction.mutate(
                      { action: 'SKIP_BUS', vehicleKey: best?.vehicleKey },
                      { onSuccess: () => showToast('Показан следующий автобус') }
                    );
                  }}
                  className="h-11 px-3.5 rounded-2xl bg-white/[0.08] border border-white/[0.08] text-white text-[13px] font-medium active:scale-[0.98] cursor-pointer"
                >
                  Другой рейс
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.light();
                    openExternalLink(snapshot.yandexGoUrl);
                  }}
                  className="h-11 px-3.5 rounded-2xl bg-white/[0.08] border border-white/[0.08] text-[#F5A623] text-[13px] font-semibold inline-flex items-center gap-1 active:scale-[0.98] cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Такси
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[13px] font-medium text-white">Насколько свободно было в автобусе?</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { level: 'FREE', label: 'Свободно', cls: 'text-[#32D74B] border-[#32D74B]/30' },
                      { level: 'MODERATE', label: 'Средне', cls: 'text-[#F5A623] border-[#F5A623]/30' },
                      { level: 'PACKED', label: 'Тесно', cls: 'text-[#FF453A] border-[#FF453A]/30' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.level}
                      type="button"
                      onClick={() => handleFeedback(item.level)}
                      className={`h-10 rounded-xl bg-black/50 border text-[13px] font-semibold active:scale-95 cursor-pointer ${item.cls}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {snapshot.phase === 'AT_COLLEGE_EXIT' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
              {[0, 30, 45, 60].map((offset) => {
                const isSelected =
                  selectedExitOffset !== null
                    ? selectedExitOffset === offset
                    : snapshot.departureOptimizer.recommendedOffsetMin === offset;
                return (
                  <button
                    key={offset}
                    type="button"
                    onClick={() => {
                      haptics.select();
                      setSelectedExitOffset(offset);
                    }}
                    className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium border transition-colors active:scale-95 cursor-pointer ${
                      isSelected
                        ? 'bg-white text-black border-white'
                        : 'bg-black/40 text-[#C8CBD1] border-white/[0.10]'
                    }`}
                  >
                    {offset === 0 ? 'Сейчас' : `Через ${offset} мин`}
                  </button>
                );
              })}
            </div>
            {activeExitSlot && (
              <button
                type="button"
                onClick={() => {
                  haptics.medium();
                  createReminder.mutate(
                    {
                      kind: 'EXIT_SLOT',
                      scheduledFor: activeExitSlot.departureIso,
                      message: `Пора выходить домой (${activeExitSlot.departureTime}). Будешь дома примерно к ${activeExitSlot.arrivalHomeTime}.`,
                    },
                    {
                      onSuccess: () => {
                        haptics.success();
                        showToast(`Напомню в ${activeExitSlot.departureTime}`);
                      },
                    }
                  );
                }}
                className="w-full h-11 rounded-2xl bg-[#F5A623] text-black text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                Напомнить в {activeExitSlot.departureTime}
              </button>
            )}
          </div>
        )}

        {snapshot.phase === 'DAY_OFF' && (
          <button
            type="button"
            onClick={() => {
              haptics.light();
              openSheet('oneoff');
            }}
            className="w-full h-11 rounded-2xl bg-white text-black text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
          >
            <Navigation className="w-4 h-4" />
            {oneOffTargetArrival
              ? `Изменить время прибытия (${oneOffTargetArrival})`
              : 'Рассчитать разовую поездку'}
          </button>
        )}
      </section>

      {/* Interactive Live Bishkek Map Preview — tap anywhere to open full map */}
      <button
        type="button"
        onClick={() => {
          haptics.light();
          setActiveTab('radar');
        }}
        className="relative w-full h-[176px] rounded-[24px] overflow-hidden border border-white/[0.08] block text-left active:scale-[0.99] transition-transform cursor-pointer"
        aria-label="Открыть живую карту автобусов"
      >
        <LiveTransitMap snapshot={snapshot} compact />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[500] h-16 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

        <div className="pointer-events-none absolute bottom-3 inset-x-3 z-[500] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-[#32D74B] shrink-0" />
            <span className="text-[13px] font-semibold text-white truncate">
              {trackedOnlineCount > 0
                ? `${pluralRu(trackedOnlineCount, 'автобус', 'автобуса', 'автобусов')} на линии`
                : liveCount > 0
                  ? `${pluralRu(liveCount, 'автобус', 'автобуса', 'автобусов')} в Бишкеке`
                  : 'Карта маршрута Бишкек'}
            </span>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-black/70 border border-white/15 px-3 py-1 text-[12px] font-semibold text-white">
            <MapIcon className="w-3.5 h-3.5 text-[#F5A623]" />
            Карта
          </span>
        </div>
      </button>

      {/* Clean 3-Row Journey Breakdown — zero truncation, zero jargon */}
      <section
        className="rounded-[24px] bg-[#121214] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden"
        aria-label="Детали поездки"
      >
        {/* Row 1: Best Bus & Stop */}
        <button
          type="button"
          onClick={() => {
            haptics.light();
            openSheet('bus');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#19191D] active:bg-[#1E1E23] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#F5A623]/14 text-[#F5A623] flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-white truncate">
                {best ? `Автобус №${best.routeNumber}` : 'Ожидание рейсов'}
              </p>
              <p className="text-[12px] text-[#8E8E93] truncate">
                {best
                  ? `${best.stopName} · ${best.adjustedWalkMin}м`
                  : 'Нажми, чтобы посмотреть остановки'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <p className="text-[14px] font-bold tabular-nums text-white">
                {best ? `через ${Math.round(best.etaMinutes)}м` : '—'}
              </p>
              {busCrowd && (
                <p
                  className={`text-[11px] font-medium ${
                    best?.crowdingLevel === 'FREE'
                      ? 'text-[#32D74B]'
                      : best?.crowdingLevel === 'PACKED'
                        ? 'text-[#FF453A]'
                        : 'text-[#F5A623]'
                  }`}
                >
                  {busCrowd.label}
                </p>
              )}
            </div>
            <ChevronRight className="w-4 h-4 text-[#5E5E64]" />
          </div>
        </button>

        {/* Row 2: Road & Traffic */}
        <button
          type="button"
          onClick={() => {
            haptics.light();
            openSheet('traffic');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#19191D] active:bg-[#1E1E23] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/[0.07] text-white flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-white truncate">
                Дорога ~{snapshot.traffic.forecastRideMin} мин
              </p>
              <p className="text-[12px] text-[#8E8E93] truncate">
                Пробки {snapshot.traffic.index} из 10, {trafficTrendLabel(snapshot.traffic.trend)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[14px] font-semibold tabular-nums text-[#F5A623]">
              {best ? `к ${best.predictedArrivalTime}` : `${snapshot.traffic.index}/10`}
            </span>
            <ChevronRight className="w-4 h-4 text-[#5E5E64]" />
          </div>
        </button>

        {/* Row 3: Weather & Time Budget */}
        <button
          type="button"
          onClick={() => {
            haptics.light();
            openSheet('budget');
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#19191D] active:bg-[#1E1E23] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/[0.07] text-white flex items-center justify-center shrink-0">
              <WeatherIcon className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-white truncate">
                {snapshot.weather.tempC > 0 ? `+${snapshot.weather.tempC}` : snapshot.weather.tempC}°C,{' '}
                {snapshot.weather.descriptionRu.toLowerCase()}
              </p>
              <p className="text-[12px] text-[#8E8E93] truncate">
                {weatherBuffer > 0
                  ? `Учтён запас +${weatherBuffer} мин на погоду`
                  : 'Погода без задержек'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[12px] font-medium text-[#8E8E93] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Расчёт
            </span>
            <ChevronRight className="w-4 h-4 text-[#5E5E64]" />
          </div>
        </button>
      </section>

      <DashboardSheets snapshot={snapshot} />
    </div>
  );
}
