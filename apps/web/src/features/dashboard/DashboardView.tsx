import type { CommuteSnapshotResponse, CrowdingLevel } from '@headway/engine';
import {
  Activity,
  Bell,
  Bus,
  Check,
  Cloud,
  CloudRain,
  CloudSnow,
  ExternalLink,
  MapPin,
  Navigation,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { BentoCard } from '../../components/ui/BentoCard';
import { HeroCard } from '../../components/ui/HeroCard';
import type { ProgressTone } from '../../components/ui/MicroProgress';
import {
  useCreateReminder,
  useLockAlarm,
  useShiftDelay,
  useSubmitFeedback,
  useToggleRoutine,
  useTripAction,
} from '../../lib/api';
import { crowdingBadge, trafficTrendLabel } from '../../lib/format';
import { getTelegramUserDisplay, haptics, openExternalLink } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';
import { DashboardSheets } from './DashboardSheets';

interface DashboardViewProps {
  snapshot: CommuteSnapshotResponse;
  isFetching: boolean;
}

export function DashboardView({ snapshot, isFetching }: DashboardViewProps) {
  const openSheet = useUiStore((s) => s.openSheet);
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

  const userDisplay = getTelegramUserDisplay(snapshot.user.firstName);
  const best = snapshot.bestOption;
  const plan = snapshot.wakeUpPlan;

  const isLiveDataFlowing =
    snapshot.user.providerMode !== 'SIMULATOR' &&
    (snapshot.providerHealth.transport.source !== 'simulator' ||
      snapshot.providerHealth.traffic.source !== 'simulator' ||
      snapshot.providerHealth.weather.source !== 'simulator');

  const isDepotHours =
    snapshot.user.providerMode !== 'SIMULATOR' &&
    Boolean(snapshot.providerHealth.transport.depotMode) &&
    (snapshot.providerHealth.transport.liveVehicleCount ?? 0) === 0;

  const heroLiveMode =
    snapshot.user.providerMode === 'SIMULATOR'
      ? 'SIM'
      : isDepotHours
        ? 'DEPOT'
        : isLiveDataFlowing
          ? 'LIVE'
          : 'SIM';

  const currentDirection = directionOverride ?? snapshot.direction;
  const toggleDirection = () => {
    const next = currentDirection === 'TO_COLLEGE' ? 'TO_HOME' : 'TO_COLLEGE';
    setDirectionOverride(next);
    showToast(next === 'TO_COLLEGE' ? 'Направление: в колледж' : 'Направление: домой');
  };

  // Resolve Hero display copy and primary action based on current DayPhase.
  const activeExitSlot =
    snapshot.departureOptimizer.slots.find((s) => s.offsetMin === selectedExitOffset) ??
    snapshot.departureOptimizer.slots.find((s) => s.isRecommended) ??
    snapshot.departureOptimizer.slots[0];

  let heroEyebrow = 'ВЫХОД ЧЕРЕЗ';
  let heroMetric = best
    ? best.liveLeaveInMin <= 0
      ? 'Сейчас'
      : `${Math.ceil(best.liveLeaveInMin)} мин`
    : plan?.plannedLeaveTime ?? '--:--';
  let heroSubCaption = plan ? `пара в ${plan.targetClassTime}` : '';
  let heroPlusLabel = 'Задержался — сдвинуть выход';
  let onHeroPlus = () => openSheet('delay');

  if (snapshot.phase === 'NIGHT_PREP') {
    heroEyebrow = 'БУДИЛЬНИК НА ЗАВТРА';
    heroMetric = plan?.alarmTime ?? '07:00';
    heroSubCaption = plan ? `выход ${plan.plannedLeaveTime}` : '';
    heroPlusLabel = 'Быстрая настройка фазы и сборов';
    onHeroPlus = () => openSheet('simulator');
  } else if (snapshot.phase === 'ON_THE_WAY') {
    heroEyebrow = best ? `В ПУТИ · АВТОБУС №${best.routeNumber}` : 'АКТИВНАЯ ПОЕЗДКА';
    heroMetric = best ? `~${best.predictedArrivalTime}` : '--:--';
    heroSubCaption = best ? `${Math.round(best.doorToDoorMin)} мин до двери` : '';
    heroPlusLabel = 'План Б или задержка';
    onHeroPlus = () => openSheet('delay');
  } else if (snapshot.phase === 'AT_COLLEGE_EXIT') {
    heroEyebrow = 'ЛУЧШИЙ ВЫХОД ДОМОЙ';
    heroMetric = activeExitSlot?.departureTime ?? snapshot.departureOptimizer.recommendedDepartureTime;
    heroSubCaption =
      activeExitSlot && activeExitSlot.minutesSavedVsNow > 0
        ? `-${activeExitSlot.minutesSavedVsNow}м в дороге`
        : `дома ~${activeExitSlot?.arrivalHomeTime ?? ''}`;
    heroPlusLabel = 'Напомнить в Telegram';
    onHeroPlus = () => {
      if (!activeExitSlot) return;
      createReminder.mutate(
        {
          kind: 'EXIT_SLOT',
          scheduledFor: activeExitSlot.departureIso,
          message: `● Пора выходить домой (${activeExitSlot.departureTime}). Прибытие ~${activeExitSlot.arrivalHomeTime}.`,
        },
        {
          onSuccess: () => {
            haptics.success();
            showToast(`Напоминание на ${activeExitSlot.departureTime} создано`);
          },
        }
      );
    };
  } else if (snapshot.phase === 'DAY_OFF') {
    heroEyebrow = oneOffTargetArrival ? `РАЗОВАЯ ПОЕЗДКА К ${oneOffTargetArrival}` : 'ВЫХОДНОЙ ДЕНЬ';
    heroMetric = oneOffTargetArrival && plan ? plan.plannedLeaveTime : 'Пар нет';
    heroSubCaption = oneOffTargetArrival ? 'время выхода' : 'автопилот на паузе';
    heroPlusLabel = 'Запланировать разовую поездку';
    onHeroPlus = () => openSheet('oneoff');
  }

  // Compute Bento Card 1 (Bus)
  const busCrowd = best ? crowdingBadge(best.crowdingLevel) : null;
  const busProgress = best ? Math.max(12, 100 - best.crowdingScore) : 15;
  const busTone: ProgressTone =
    best?.crowdingLevel === 'FREE'
      ? 'free'
      : best?.crowdingLevel === 'PACKED'
        ? 'alert'
        : 'amber';

  // Compute Bento Card 2 (Stop)
  const topStop = snapshot.rankedStops[0];
  const stopWalkMin = best?.adjustedWalkMin ?? topStop?.adjustedWalkMin ?? 5;
  const stopMarginMin = best ? Math.round(best.liveLeaveInMin) : 0;
  const stopProgress = best
    ? Math.min(100, Math.max(15, 100 - Math.max(0, best.liveLeaveInMin) * 6))
    : 45;

  // Compute Bento Card 3 (Traffic)
  const trafficProgress = snapshot.traffic.index * 10;
  const trafficTone: ProgressTone =
    snapshot.traffic.index >= 8 ? 'alert' : snapshot.traffic.index <= 4 ? 'free' : 'amber';

  // Compute Bento Card 4 (Weather & Buffer)
  const weatherBuffer = plan?.weatherBufferMin ?? (snapshot.weather.isSnowOrIce ? 13 : 0);
  const weatherProgress = snapshot.weather.isSnowOrIce
    ? 86
    : snapshot.weather.precipitationMm > 0.2
      ? 60
      : 22;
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
          showToast('Калибровка обновлена');
        },
      }
    );
  };

  return (
    <div className="space-y-3">
      <HeroCard
        liveMode={heroLiveMode}
        onStatusClick={() => openSheet('simulator')}
        onQuickToggle={toggleDirection}
        isRefreshing={isFetching}
        avatarUrl={userDisplay.photoUrl}
        initials={userDisplay.initials}
        eyebrow={heroEyebrow}
        primaryMetric={heroMetric}
        subCaption={heroSubCaption}
        onPlusClick={onHeroPlus}
        plusAriaLabel={heroPlusLabel}
        weatherCondition={snapshot.weather.condition}
        directionLabel={currentDirection === 'TO_COLLEGE' ? 'В колледж' : 'Домой'}
      />

      {/* Phase-specific quick control strip */}
      {snapshot.phase === 'NIGHT_PREP' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
            {snapshot.routineModules.map((mod) => (
              <button
                key={mod.id}
                type="button"
                disabled={toggleRoutine.isPending}
                onClick={() => {
                  haptics.light();
                  toggleRoutine.mutate({ moduleId: mod.id, isEnabled: !mod.isEnabled });
                }}
                className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium border transition-colors active:scale-95 cursor-pointer flex items-center gap-1.5 ${
                  mod.isEnabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#121214] text-[#C8CBD1] border-white/[0.08] hover:bg-[#19191D]'
                }`}
              >
                <span>{mod.title}</span>
                {mod.durationMin > 0 && (
                  <span
                    className={`tabular-nums text-[12px] ${
                      mod.isEnabled ? 'text-black/70' : 'text-[#F5A623]'
                    }`}
                  >
                    +{mod.durationMin}м
                  </span>
                )}
              </button>
            ))}
          </div>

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
                      ? res.automationTag
                        ? `Будильник зафиксирован · ${res.automationTag}`
                        : `Будильник зафиксирован на ${res.alarmTime ?? ''}`
                      : 'Фиксация будильника снята'
                  );
                },
              });
            }}
            className={`w-full h-11 rounded-[18px] border text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer ${
              snapshot.alarmLocked
                ? 'bg-[#32D74B]/14 border-[#32D74B]/35 text-[#32D74B]'
                : 'bg-[#121214] border-white/[0.08] text-white hover:bg-[#19191D]'
            }`}
          >
            {snapshot.alarmLocked ? (
              <>
                <Check className="w-4 h-4" />
                Будильник зафиксирован · {plan?.alarmTime ?? ''}
              </>
            ) : (
              <>
                <Bell className="w-4 h-4 text-[#F5A623]" />
                Зафиксировать будильник
              </>
            )}
          </button>
        </div>
      )}

      {snapshot.phase === 'MORNING_COUNTDOWN' && (
        <div className="rounded-[22px] bg-[#121214] border border-white/[0.06] p-3.5 space-y-3">
          <p className="text-[13px] leading-snug text-white/90">
            {best
              ? `Выходи через ${Math.max(0, Math.ceil(best.liveLeaveInMin))} мин → ост. ${best.stopName} → №${best.routeNumber}${
                  best.crowdingLevel === 'FREE' ? ' (идёт вторым, будет свободным)' : ''
                }`
              : 'Ожидаем ближайшие рейсы по остановкам.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                haptics.medium();
                tripAction.mutate(
                  { action: 'START' },
                  { onSuccess: () => showToast('Режим «В пути» включён') }
                );
              }}
              className="flex-1 h-10 rounded-full bg-white text-black text-[13px] font-semibold active:scale-[0.97] transition-transform cursor-pointer"
            >
              Я вышел
            </button>
            {[5, 10, 15].map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => {
                  haptics.light();
                  shiftDelay.mutate(min, {
                    onSuccess: () => showToast(`Сдвиг +${min} мин`),
                  });
                }}
                className={`h-10 px-3 rounded-full border text-[12px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  snapshot.delayOffsetMin === min
                    ? 'bg-[#F5A623] text-black border-[#F5A623]'
                    : 'bg-[#1B1B1F] text-white/85 border-white/[0.08]'
                }`}
              >
                +{min}м
              </button>
            ))}
          </div>
        </div>
      )}

      {snapshot.phase === 'ON_THE_WAY' && (
        <div className="rounded-[22px] bg-[#121214] border border-white/[0.08] p-4 space-y-3">
          {best && (
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {[
                { label: 'Пешком', val: `${best.adjustedWalkMin}м` },
                { label: `№${best.routeNumber}`, val: `${Math.round(best.etaMinutes)}м` },
                { label: 'В пути', val: `${best.rideMin}м` },
                { label: 'Аудитория', val: `${best.campusWalkMin}м` },
              ].map((step) => (
                <div
                  key={step.label}
                  className="rounded-xl bg-black/45 border border-white/[0.05] py-2 px-1"
                >
                  <p className="text-[10px] text-[#8E8E93] truncate">{step.label}</p>
                  <p className="text-[14px] font-bold tabular-nums text-white mt-0.5">{step.val}</p>
                </div>
              ))}
            </div>
          )}

          {!showFeedbackPrompt ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  haptics.medium();
                  tripAction.mutate(
                    { action: 'SKIP_BUS', vehicleKey: best?.vehicleKey },
                    { onSuccess: () => showToast('План Б: показан следующий рейс') }
                  );
                }}
                className="flex-1 h-10 rounded-full bg-[#1C1C20] border border-white/[0.08] text-white text-[12px] font-semibold active:scale-95 cursor-pointer"
              >
                Пропустил / Битком
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.light();
                  openExternalLink(snapshot.yandexGoUrl);
                }}
                className="h-10 px-3.5 rounded-full bg-[#1C1C20] border border-white/[0.08] text-[#F5A623] text-[12px] font-semibold inline-flex items-center gap-1 active:scale-95 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Такси
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.success();
                  setShowFeedbackPrompt(true);
                  tripAction.mutate({ action: 'ARRIVE' });
                }}
                className="h-10 px-4 rounded-full bg-white text-black text-[12px] font-semibold active:scale-95 cursor-pointer"
              >
                Я на месте
              </button>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <p className="text-[13px] font-medium text-white">Как доехал? Оцени салон:</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { level: 'FREE', label: 'Свободно', cls: 'text-[#32D74B] border-[#32D74B]/30' },
                    { level: 'MODERATE', label: 'Норм', cls: 'text-[#F5A623] border-[#F5A623]/30' },
                    { level: 'PACKED', label: 'Битком', cls: 'text-[#FF453A] border-[#FF453A]/30' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => handleFeedback(item.level)}
                    className={`h-10 rounded-xl bg-[#1B1B1F] border text-[13px] font-semibold active:scale-95 cursor-pointer ${item.cls}`}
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
                    : 'bg-[#121214] text-[#C8CBD1] border-white/[0.08]'
                }`}
              >
                {offset === 0 ? 'Уехать сразу' : `Подождать +${offset}м`}
              </button>
            );
          })}
        </div>
      )}

      {snapshot.phase === 'DAY_OFF' && (
        <button
          type="button"
          onClick={() => {
            haptics.light();
            openSheet('oneoff');
          }}
          className="w-full h-11 rounded-[18px] bg-[#121214] border border-white/[0.08] text-white text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
        >
          <Navigation className="w-4 h-4 text-[#F5A623]" />
          {oneOffTargetArrival
            ? `Изменить время разовой поездки (${oneOffTargetArrival})`
            : 'Разовая поездка — выбрать время прибытия'}
        </button>
      )}

      {/* 2x2 Bento Grid matching reference proportions & amber micro-progress bars */}
      <section className="grid grid-cols-2 gap-3" aria-label="Ключевые показатели поездки">
        <BentoCard
          delayIndex={0}
          icon={<Bus className="w-7 h-7" strokeWidth={1.65} />}
          badge={busCrowd?.label ?? 'LIVE'}
          badgeClassName={busCrowd?.colorClass ?? 'bg-white/[0.12] text-white'}
          title="Лучший автобус на посадку"
          primaryStat={best ? `№${best.routeNumber}` : '—'}
          secondaryStat={best ? `через ${Math.round(best.etaMinutes)}м` : 'ждём'}
          progress={busProgress}
          progressTone={busTone}
          onClick={() => openSheet('bus')}
        />

        <BentoCard
          delayIndex={1}
          icon={<MapPin className="w-7 h-7" strokeWidth={1.65} />}
          badge="#1"
          title={best?.stopName ?? topStop?.stop.name ?? 'Остановка'}
          primaryStat={`${stopWalkMin} мин`}
          secondaryStat={stopMarginMin >= 0 ? `+${stopMarginMin}м запас` : 'ускорься'}
          secondaryClassName={stopMarginMin < 0 ? 'text-[#FF453A]' : 'text-[#F5A623]'}
          progress={stopProgress}
          progressTone={stopMarginMin < 0 ? 'alert' : 'amber'}
          onClick={() => openSheet('stops')}
        />

        <BentoCard
          delayIndex={2}
          icon={<Activity className="w-7 h-7" strokeWidth={1.65} />}
          badge={snapshot.traffic.index >= 8 ? 'ПИК' : '2GIS'}
          badgeClassName={
            snapshot.traffic.index >= 8
              ? 'bg-[#FF453A]/15 text-[#FF453A]'
              : 'bg-white/[0.12] text-white'
          }
          title={`Пробки · ${trafficTrendLabel(snapshot.traffic.trend)}`}
          primaryStat={`${snapshot.traffic.index}/10`}
          secondaryStat={`${snapshot.traffic.forecastRideMin} мин`}
          progress={trafficProgress}
          progressTone={trafficTone}
          onClick={() => openSheet('traffic')}
        />

        <BentoCard
          delayIndex={3}
          icon={<WeatherIcon className="w-7 h-7" strokeWidth={1.65} />}
          badge={snapshot.weather.source !== 'simulator' ? 'LIVE' : 'SIM'}
          title={`Погода · ${snapshot.weather.descriptionRu}`}
          primaryStat={`${snapshot.weather.tempC > 0 ? '+' : ''}${snapshot.weather.tempC}°C`}
          secondaryStat={weatherBuffer > 0 ? `+${weatherBuffer} мин` : 'без буфера'}
          progress={weatherProgress}
          progressTone={weatherBuffer >= 10 ? 'alert' : 'amber'}
          onClick={() => openSheet('budget')}
        />
      </section>

      {/* Smart Reason Card explaining the winner vs runner-up */}
      {best && (
        <div className="rounded-[22px] bg-[#121214] border border-white/[0.06] px-4 py-3.5 flex items-start gap-3">
          <Sparkles className="w-[18px] h-[18px] text-[#F5A623] shrink-0 mt-0.5" strokeWidth={1.8} />
          <p className="text-[13px] leading-[1.4] text-[#D1D1D6]">{best.reasonText}</p>
        </div>
      )}

      <DashboardSheets snapshot={snapshot} />
    </div>
  );
}
