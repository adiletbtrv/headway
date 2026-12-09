import type {
  CommuteSnapshotResponse,
  DayPhase,
  Direction,
  ProviderMode,
  SimulatorScenario,
} from '@headway/engine';
import { Check, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import {
  useCreateRoutineModule,
  useCreateStop,
  useDeleteRoutineModule,
  useDeleteStop,
  useTransportCatalog,
  useUpdateRoutineModule,
  useUpdateSettings,
  useUpsertSchedule,
} from '../../lib/api';
import { DAY_NAMES_FULL, phaseLabel, scenarioLabel } from '../../lib/format';
import { haptics } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';

interface SettingsSheetsProps {
  snapshot: CommuteSnapshotResponse;
}

const ORDERED_DAYS = [1, 2, 3, 4, 5, 6, 0];
const PHASES: (DayPhase | null)[] = [
  null,
  'NIGHT_PREP',
  'MORNING_COUNTDOWN',
  'ON_THE_WAY',
  'AT_COLLEGE_EXIT',
  'DAY_OFF',
];
const SCENARIOS: SimulatorScenario[] = [
  'BUS_BUNCHING',
  'NORMAL_MORNING',
  'SNOW_TRAFFIC_JAM',
  'EVENING_PEAK',
];

export function SettingsSheets({ snapshot }: SettingsSheetsProps) {
  const activeSheet = useUiStore((s) => s.activeSheet);
  const closeSheet = useUiStore((s) => s.closeSheet);
  const showToast = useUiStore((s) => s.showToast);

  const updateSettings = useUpdateSettings();
  const upsertSchedule = useUpsertSchedule();
  const createRoutine = useCreateRoutineModule();
  const updateRoutine = useUpdateRoutineModule();
  const deleteRoutine = useDeleteRoutineModule();
  const createStop = useCreateStop();
  const deleteStop = useDeleteStop();

  // Add routine state
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineMin, setNewRoutineMin] = useState(10);

  // Add stop state
  const [newStopName, setNewStopName] = useState('');
  const [newStopWalk, setNewStopWalk] = useState(6);
  const [newStopRoutes, setNewStopRoutes] = useState('105, 6, 57');
  const [newStopDir, setNewStopDir] = useState<Direction>('TO_COLLEGE');
  const [catalogQuery, setCatalogQuery] = useState('');

  const { data: catalog } = useTransportCatalog(activeSheet === 'settings-stops');
  const filteredCatalogStops = (catalog?.stops ?? []).filter((st) => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      st.name.toLowerCase().includes(q) ||
      st.district.toLowerCase().includes(q) ||
      st.routeNumbers.some((r) => r.includes(q))
    );
  });

  // Notifications input is controlled directly by snapshot.user.eveningCheckinTime.

  return (
    <>
      {/* Schedule Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-schedule'}
        onClose={closeSheet}
        title="Расписание пар"
        subtitle="Дни учёбы, начало первой и конец последней пары"
      >
        <div className="space-y-2.5">
          {ORDERED_DAYS.map((dow) => {
            const day = snapshot.schedule.find((s) => s.dayOfWeek === dow) ?? {
              id: `d-${dow}`,
              dayOfWeek: dow,
              isClassDay: dow !== 0,
              firstClassTime: '08:30',
              lastClassTime: '16:10',
              campusWalkMin: 4,
              arriveEarlyMarginMin: 8,
            };

            return (
              <div
                key={dow}
                className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-white">
                    {DAY_NAMES_FULL[dow]}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.light();
                      upsertSchedule.mutate(
                        {
                          dayOfWeek: dow,
                          isClassDay: !day.isClassDay,
                          firstClassTime: day.firstClassTime,
                          lastClassTime: day.lastClassTime,
                          campusWalkMin: day.campusWalkMin,
                          arriveEarlyMarginMin: day.arriveEarlyMarginMin,
                        },
                        { onSuccess: () => showToast('Расписание обновлено') }
                      );
                    }}
                    className={`h-7 px-3 rounded-full text-[11px] font-semibold cursor-pointer ${
                      day.isClassDay
                        ? 'bg-[#32D74B]/18 text-[#32D74B]'
                        : 'bg-white/[0.08] text-[#8E8E93]'
                    }`}
                  >
                    {day.isClassDay ? 'Учебный' : 'Выходной'}
                  </button>
                </div>

                {day.isClassDay && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="rounded-xl bg-black/45 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#8E8E93]">Начало</span>
                      <input
                        type="time"
                        value={day.firstClassTime}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (!nextVal || nextVal === day.firstClassTime) return;
                          haptics.light();
                          upsertSchedule.mutate(
                            {
                              dayOfWeek: dow,
                              isClassDay: true,
                              firstClassTime: nextVal,
                              lastClassTime: day.lastClassTime,
                              campusWalkMin: day.campusWalkMin,
                              arriveEarlyMarginMin: day.arriveEarlyMarginMin,
                            },
                            { onSuccess: () => showToast(`${DAY_NAMES_FULL[dow]}: с ${nextVal}`) }
                          );
                        }}
                        className="bg-transparent text-[13px] font-semibold tabular-nums text-white [color-scheme:dark]"
                      />
                    </label>
                    <label className="rounded-xl bg-black/45 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#8E8E93]">Конец</span>
                      <input
                        type="time"
                        value={day.lastClassTime}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (!nextVal || nextVal === day.lastClassTime) return;
                          haptics.light();
                          upsertSchedule.mutate(
                            {
                              dayOfWeek: dow,
                              isClassDay: true,
                              firstClassTime: day.firstClassTime,
                              lastClassTime: nextVal,
                              campusWalkMin: day.campusWalkMin,
                              arriveEarlyMarginMin: day.arriveEarlyMarginMin,
                            },
                            { onSuccess: () => showToast(`${DAY_NAMES_FULL[dow]}: до ${nextVal}`) }
                          );
                        }}
                        className="bg-transparent text-[13px] font-semibold tabular-nums text-white [color-scheme:dark]"
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </BottomSheet>

      {/* Routines Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-routines'}
        onClose={closeSheet}
        title="Модули сборов"
        subtitle="Базовые сборы и длительность каждого утреннего модуля"
      >
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Базовые сборы</p>
              <p className="text-[11px] text-[#8E8E93]">Одеться, собрать рюкзак, выйти</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Уменьшить базовые сборы"
                onClick={() => {
                  haptics.light();
                  updateSettings.mutate({
                    basePrepMin: Math.max(5, snapshot.user.basePrepMin - 2),
                  });
                }}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-white cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-11 text-center text-[15px] font-bold tabular-nums text-[#F5A623]">
                {snapshot.user.basePrepMin}м
              </span>
              <button
                type="button"
                aria-label="Увеличить базовые сборы"
                onClick={() => {
                  haptics.light();
                  updateSettings.mutate({
                    basePrepMin: Math.min(90, snapshot.user.basePrepMin + 2),
                  });
                }}
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {snapshot.routineModules.map((mod) => (
              <div
                key={mod.id}
                className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <span className="text-[14px] font-medium text-white truncate">{mod.title}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Уменьшить ${mod.title}`}
                    onClick={() => {
                      haptics.light();
                      updateRoutine.mutate({
                        id: mod.id,
                        durationMin: Math.max(0, mod.durationMin - 1),
                      });
                    }}
                    className="w-7 h-7 rounded-full bg-white/[0.07] flex items-center justify-center text-white cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center text-[13px] font-semibold tabular-nums text-[#F5A623]">
                    +{mod.durationMin}м
                  </span>
                  <button
                    type="button"
                    aria-label={`Увеличить ${mod.title}`}
                    onClick={() => {
                      haptics.light();
                      updateRoutine.mutate({
                        id: mod.id,
                        durationMin: Math.min(90, mod.durationMin + 1),
                      });
                    }}
                    className="w-7 h-7 rounded-full bg-white/[0.07] flex items-center justify-center text-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Удалить ${mod.title}`}
                    onClick={() => {
                      haptics.medium();
                      deleteRoutine.mutate(mod.id, {
                        onSuccess: () => showToast(`Удалён модуль «${mod.title}»`),
                      });
                    }}
                    className="w-7 h-7 rounded-full bg-[#FF453A]/12 text-[#FF453A] flex items-center justify-center ml-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRoutineTitle.trim()) return;
              createRoutine.mutate(
                { title: newRoutineTitle.trim(), durationMin: newRoutineMin, isEnabled: true },
                {
                  onSuccess: () => {
                    setNewRoutineTitle('');
                    showToast('Модуль добавлен');
                  },
                }
              );
            }}
            className="rounded-2xl bg-black/50 border border-white/[0.08] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              placeholder="Новый модуль (напр. Кофе)"
              value={newRoutineTitle}
              onChange={(e) => setNewRoutineTitle(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-[#5E5E64] outline-none"
            />
            <input
              type="number"
              min={1}
              max={60}
              value={newRoutineMin}
              onChange={(e) => setNewRoutineMin(Number(e.target.value) || 5)}
              className="w-12 rounded-lg bg-[#1B1B1F] px-2 py-1 text-center text-[13px] tabular-nums text-white"
            />
            <button
              type="submit"
              className="h-8 px-3 rounded-xl bg-[#F5A623] text-black text-[12px] font-semibold cursor-pointer"
            >
              Добавить
            </button>
          </form>
        </div>
      </BottomSheet>

      {/* Stops Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-stops'}
        onClose={closeSheet}
        title="Остановки и маршруты"
        subtitle="Список остановок Бишкека с временем пешком и номерами автобусов"
      >
        <div className="space-y-3">
          <div className="space-y-2">
            {snapshot.stops.map((stop) => (
              <div
                key={stop.id}
                className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] px-3.5 py-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-white truncate">{stop.name}</p>
                  <p className="text-[12px] text-[#8E8E93] tabular-nums">
                    {stop.direction === 'TO_COLLEGE' ? 'В колледж' : 'Домой'} ·{' '}
                    {stop.direction === 'TO_COLLEGE' ? stop.walkFromHomeMin : stop.walkFromCollegeMin}
                    м · №{stop.routeNumbers.join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Удалить остановку ${stop.name}`}
                  onClick={() => {
                    haptics.medium();
                    deleteStop.mutate(stop.id, {
                      onSuccess: () => showToast('Остановка удалена'),
                    });
                  }}
                  className="w-8 h-8 rounded-full bg-[#FF453A]/12 text-[#FF453A] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-black/50 border border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-white">
                Каталог Бишкека (e-meria.kg)
              </p>
              {catalog && (
                <span className="text-[10px] font-semibold text-[#32D74B] tabular-nums">
                  {catalog.totalRoutes} маршр. · {catalog.liveVehiclesOnline} онлайн
                </span>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5E5E64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Поиск остановки или маршрута (напр. 10, ЦУМ)"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                className="w-full h-9 rounded-xl bg-[#1B1B1F] pl-8 pr-3 text-[12px] text-white placeholder:text-[#5E5E64]"
              />
            </div>

            <div className="max-h-40 overflow-y-auto space-y-1.5 scrollbar-none">
              {filteredCatalogStops.slice(0, 6).map((catStop) => (
                <div
                  key={catStop.id}
                  className="rounded-xl bg-[#1B1B1F] border border-white/[0.05] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-white truncate">{catStop.name}</p>
                    <p className="text-[11px] text-[#8E8E93] truncate">
                      {catStop.district} · №{catStop.routeNumbers.join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.medium();
                      createStop.mutate(
                        {
                          name: catStop.name,
                          lat: catStop.lat,
                          lng: catStop.lng,
                          walkFromHomeMin: newStopWalk,
                          walkFromCollegeMin: newStopWalk,
                          routeNumbers: catStop.routeNumbers,
                          direction: newStopDir,
                        },
                        {
                          onSuccess: () => showToast(`Добавлена «${catStop.name}»`),
                        }
                      );
                    }}
                    className="shrink-0 h-7 px-2.5 rounded-lg bg-[#F5A623]/15 text-[#F5A623] text-[11px] font-semibold cursor-pointer"
                  >
                    + Добавить
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newStopName.trim()) return;
              const routes = newStopRoutes
                .split(',')
                .map((r) => r.trim())
                .filter(Boolean);
              if (routes.length === 0) return;

              createStop.mutate(
                {
                  name: newStopName.trim(),
                  lat: 42.852,
                  lng: 74.605,
                  walkFromHomeMin: newStopWalk,
                  walkFromCollegeMin: newStopWalk,
                  routeNumbers: routes,
                  direction: newStopDir,
                },
                {
                  onSuccess: () => {
                    setNewStopName('');
                    showToast('Остановка добавлена');
                  },
                }
              );
            }}
            className="rounded-2xl bg-black/50 border border-white/[0.08] p-3.5 space-y-2.5"
          >
            <p className="text-[12px] font-semibold text-white">Добавить остановку</p>
            <input
              type="text"
              placeholder="Название (напр. Политех / Манаса)"
              value={newStopName}
              onChange={(e) => setNewStopName(e.target.value)}
              className="w-full h-10 rounded-xl bg-[#1B1B1F] px-3 text-[13px] text-white placeholder:text-[#5E5E64]"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={newStopDir}
                onChange={(e) => setNewStopDir(e.target.value as Direction)}
                className="h-9 rounded-xl bg-[#1B1B1F] px-2 text-[12px] text-white"
              >
                <option value="TO_COLLEGE">В колледж</option>
                <option value="TO_HOME">Домой</option>
              </select>
              <input
                type="number"
                min={1}
                max={40}
                value={newStopWalk}
                onChange={(e) => setNewStopWalk(Number(e.target.value) || 5)}
                className="h-9 rounded-xl bg-[#1B1B1F] px-2 text-center text-[12px] tabular-nums text-white"
                placeholder="мин"
              />
              <input
                type="text"
                value={newStopRoutes}
                onChange={(e) => setNewStopRoutes(e.target.value)}
                className="h-9 rounded-xl bg-[#1B1B1F] px-2 text-[12px] text-white"
                placeholder="38, 42"
              />
            </div>
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#F5A623] text-black text-[13px] font-semibold cursor-pointer"
            >
              Сохранить остановку
            </button>
          </form>
        </div>
      </BottomSheet>

      {/* Providers & Simulator Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-providers'}
        onClose={closeSheet}
        title="Провайдеры и симулятор"
        subtitle="Живые адаптеры Бишкека, резервный симулятор и выбор фазы дня"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] divide-y divide-white/[0.06]">
            {[
              { label: 'Open-Meteo (Погода)', status: snapshot.providerHealth.weather },
              { label: 'Менин Шаарым (Автобусы)', status: snapshot.providerHealth.transport },
              { label: '2GIS (Пробки)', status: snapshot.providerHealth.traffic },
            ].map((item) => (
              <div key={item.label} className="px-3.5 py-3 flex items-center justify-between">
                <span className="text-[13px] text-white">{item.label}</span>
                <span
                  className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                    item.status.source === 'live'
                      ? 'bg-[#32D74B]/15 text-[#32D74B]'
                      : item.status.source === 'cache'
                        ? 'bg-white/[0.12] text-white'
                        : 'bg-[#F5A623]/15 text-[#F5A623]'
                  }`}
                >
                  {item.status.source}
                </span>
              </div>
            ))}
          </div>

          <div>
            <p className="text-[12px] text-[#8E8E93] mb-2">Режим источника</p>
            <div className="grid grid-cols-2 gap-2">
              {(['AUTO', 'SIMULATOR'] as ProviderMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    haptics.select();
                    updateSettings.mutate(
                      { providerMode: mode },
                      { onSuccess: () => showToast(`Режим: ${mode}`) }
                    );
                  }}
                  className={`h-10 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                    snapshot.user.providerMode === mode
                      ? 'bg-white text-black border-white'
                      : 'bg-[#1B1B1F] text-white/85 border-white/[0.08]'
                  }`}
                >
                  {mode === 'AUTO' ? 'AUTO (Live → Sim)' : 'SIMULATOR'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[12px] text-[#8E8E93] mb-2">Сценарий симулятора</p>
            <div className="space-y-1.5">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => {
                    haptics.select();
                    updateSettings.mutate(
                      { simulatorScenario: sc },
                      { onSuccess: () => showToast(scenarioLabel(sc)) }
                    );
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-[13px] font-medium cursor-pointer ${
                    snapshot.user.simulatorScenario === sc
                      ? 'bg-white/[0.1] border-[#F5A623]/50 text-white'
                      : 'bg-[#1B1B1F] border-white/[0.06] text-white/85'
                  }`}
                >
                  <span>{scenarioLabel(sc)}</span>
                  {snapshot.user.simulatorScenario === sc && (
                    <Check className="w-4 h-4 text-[#F5A623]" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[12px] text-[#8E8E93] mb-2">Принудительная фаза дня</p>
            <div className="grid grid-cols-3 gap-2">
              {PHASES.map((ph) => (
                <button
                  key={ph ?? 'auto'}
                  type="button"
                  onClick={() => {
                    haptics.select();
                    updateSettings.mutate(
                      { phaseOverride: ph },
                      { onSuccess: () => showToast(`Фаза: ${phaseLabel(ph)}`) }
                    );
                  }}
                  className={`h-9 rounded-xl border text-[12px] font-medium cursor-pointer ${
                    snapshot.user.phaseOverride === ph
                      ? 'bg-[#F5A623] text-black border-[#F5A623]'
                      : 'bg-[#1B1B1F] text-white/85 border-white/[0.08]'
                  }`}
                >
                  {phaseLabel(ph)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Notifications & Auto-Alarm Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-notifications'}
        onClose={closeSheet}
        title="Уведомления и авто-будильник"
        subtitle="Расписание сообщений Telegram-бота и тег для MacroDroid / Shortcuts"
      >
        <div className="space-y-3">
          <label className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Вечерний чек-ин</p>
              <p className="text-[11px] text-[#8E8E93]">Когда бот пришлёт расчёт на завтра</p>
            </div>
            <input
              type="time"
              value={snapshot.user.eveningCheckinTime}
              onChange={(e) => {
                const nextVal = e.target.value;
                if (nextVal && nextVal !== snapshot.user.eveningCheckinTime) {
                  updateSettings.mutate(
                    { eveningCheckinTime: nextVal },
                    { onSuccess: () => showToast(`Чек-ин в ${nextVal}`) }
                  );
                }
              }}
              className="bg-black border border-white/[0.12] rounded-xl px-2.5 py-1.5 text-[14px] font-semibold tabular-nums text-white [color-scheme:dark]"
            />
          </label>

          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Старт утреннего трекера</p>
              <p className="text-[11px] text-[#8E8E93]">За сколько минут до выхода</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Уменьшить время утреннего трекера"
                onClick={() =>
                  updateSettings.mutate({
                    morningLeadMin: Math.max(15, snapshot.user.morningLeadMin - 5),
                  })
                }
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-white cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-11 text-center text-[14px] font-bold tabular-nums text-[#F5A623]">
                {snapshot.user.morningLeadMin}м
              </span>
              <button
                type="button"
                aria-label="Увеличить время утреннего трекера"
                onClick={() =>
                  updateSettings.mutate({
                    morningLeadMin: Math.min(120, snapshot.user.morningLeadMin + 5),
                  })
                }
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              haptics.light();
              updateSettings.mutate(
                { autoAlarmTagEnabled: !snapshot.user.autoAlarmTagEnabled },
                { onSuccess: () => showToast('Настройка тега ALARM сохранена') }
              );
            }}
            className="w-full rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div className="pr-3">
              <p className="text-[14px] font-semibold text-white">Тег ALARM:HH:MM</p>
              <p className="text-[11px] text-[#8E8E93]">
                Добавлять строку для авто-будильника MacroDroid / iOS Shortcuts
              </p>
            </div>
            <span
              className={`shrink-0 h-7 w-12 rounded-full p-1 transition-colors flex items-center ${
                snapshot.user.autoAlarmTagEnabled ? 'bg-[#32D74B] justify-end' : 'bg-white/15 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>
        </div>
      </BottomSheet>
    </>
  );
}
