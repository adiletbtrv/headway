import type {
  CommuteSnapshotResponse,
  DayPhase,
  Direction,
  ProviderMode,
  SimulatorScenario,
} from '@headway/engine';
import { Check, MapPin, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { PlaceMapPicker } from '../../components/ui/PlaceMapPicker';
import {
  useCreateRoutineModule,
  useCreateStop,
  useDeleteRoutineModule,
  useDeleteStop,
  useGeocodeSearch,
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

  // Places editor state
  const [placeTab, setPlaceTab] = useState<'HOME' | 'COLLEGE'>('HOME');
  const [placeQuery, setPlaceQuery] = useState('');
  const [collegeLabelInput, setCollegeLabelInput] = useState(snapshot.user.collegeName);
  const { data: geocodeData, isFetching: isSearchingPlaces } = useGeocodeSearch(
    activeSheet === 'settings-places' ? placeQuery : ''
  );

  // Add routine state
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineMin, setNewRoutineMin] = useState(10);

  // Stops sheet state
  const [stopsDirTab, setStopsDirTab] = useState<Direction>('TO_COLLEGE');
  const [newStopName, setNewStopName] = useState('');
  const [newStopWalk, setNewStopWalk] = useState(5);
  const [newStopRoutes, setNewStopRoutes] = useState('105, 6');
  const [catalogQuery, setCatalogQuery] = useState('');

  const { data: catalog } = useTransportCatalog(activeSheet === 'settings-stops');
  const filteredCatalogStops = (catalog?.stops ?? []).filter((st) => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      st.name.toLowerCase().includes(q) ||
      st.district.toLowerCase().includes(q) ||
      st.routeNumbers.some((r) => r.toLowerCase().includes(q))
    );
  });
  const stopsForTab = snapshot.stops.filter((s) => s.direction === stopsDirTab);

  return (
    <>
      {/* Home & College Address Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-places'}
        onClose={closeSheet}
        title="Дом и место учёбы"
        subtitle="Укажи адреса в Бишкеке — по ним строятся карта и расчёт времени"
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/50 p-1 border border-white/[0.07]">
            {(
              [
                { id: 'HOME', label: 'Дом' },
                { id: 'COLLEGE', label: 'Колледж / Работа' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  haptics.select();
                  setPlaceTab(tab.id);
                  setPlaceQuery('');
                }}
                className={`h-9 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer ${
                  placeTab === tab.id ? 'bg-white text-black' : 'text-[#8E8E93]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <PlaceMapPicker
            lat={placeTab === 'HOME' ? snapshot.user.homeLat : snapshot.user.collegeLat}
            lng={placeTab === 'HOME' ? snapshot.user.homeLng : snapshot.user.collegeLng}
            accent={placeTab === 'HOME' ? 'home' : 'college'}
            onPick={(lat, lng) => {
              haptics.medium();
              if (placeTab === 'HOME') {
                updateSettings.mutate(
                  { homeLat: lat, homeLng: lng },
                  { onSuccess: () => showToast('Точка дома обновлена на карте') }
                );
              } else {
                updateSettings.mutate(
                  { collegeLat: lat, collegeLng: lng },
                  { onSuccess: () => showToast('Точка колледжа обновлена на карте') }
                );
              }
            }}
          />

          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[#8E8E93]">
                {placeTab === 'HOME' ? 'Координаты дома' : 'Координаты места учёбы'}
              </p>
              <p className="text-[13px] font-semibold text-white truncate mt-0.5 tabular-nums">
                {placeTab === 'HOME'
                  ? `${snapshot.user.homeLat.toFixed(4)}, ${snapshot.user.homeLng.toFixed(4)}`
                  : `${snapshot.user.collegeName} · ${snapshot.user.collegeLat.toFixed(4)}, ${snapshot.user.collegeLng.toFixed(4)}`}
              </p>
            </div>
            <MapPin className="w-4 h-4 text-[#F5A623] shrink-0" />
          </div>

          {placeTab === 'COLLEGE' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={collegeLabelInput}
                onChange={(e) => setCollegeLabelInput(e.target.value)}
                placeholder="Название (напр. IT&Business College)"
                className="flex-1 h-10 rounded-xl bg-[#1B1B1F] border border-white/[0.08] px-3 text-[13px] text-white placeholder:text-[#5E5E64]"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = collegeLabelInput.trim();
                  if (!trimmed) return;
                  haptics.light();
                  updateSettings.mutate(
                    { collegeName: trimmed },
                    { onSuccess: () => showToast('Название обновлено') }
                  );
                }}
                className="h-10 px-3.5 rounded-xl bg-white text-black text-[12px] font-semibold cursor-pointer"
              >
                Сохранить
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5E5E64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                placeholder="Поиск адреса в Бишкеке (напр. Улан-2, Анкара 87)"
                className="w-full h-11 rounded-2xl bg-[#1B1B1F] border border-white/[0.08] pl-9 pr-3 text-[13px] text-white placeholder:text-[#5E5E64]"
              />
            </div>

            {isSearchingPlaces && (
              <p className="text-[12px] text-[#8E8E93] px-1">Ищем адреса в Бишкеке...</p>
            )}

            <div className="space-y-1.5">
              {(geocodeData?.results ?? []).map((place) => (
                <button
                  key={`${place.lat}-${place.lng}`}
                  type="button"
                  onClick={() => {
                    haptics.medium();
                    if (placeTab === 'HOME') {
                      updateSettings.mutate(
                        { homeLat: place.lat, homeLng: place.lng },
                        {
                          onSuccess: () => {
                            showToast(`Дом: ${place.label}`);
                            setPlaceQuery('');
                          },
                        }
                      );
                    } else {
                      setCollegeLabelInput(place.label);
                      updateSettings.mutate(
                        {
                          collegeName: place.label,
                          collegeLat: place.lat,
                          collegeLng: place.lng,
                        },
                        {
                          onSuccess: () => {
                            showToast(`Колледж: ${place.label}`);
                            setPlaceQuery('');
                          },
                        }
                      );
                    }
                  }}
                  className="w-full rounded-2xl bg-[#1B1B1F] hover:bg-[#222228] border border-white/[0.06] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-white truncate">{place.label}</p>
                    <p className="text-[11px] text-[#8E8E93] truncate">{place.subtitle}</p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#F5A623] shrink-0">Выбрать</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Schedule Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-schedule'}
        onClose={closeSheet}
        title="Расписание пар"
        subtitle="Включи учебные дни и укажи начало первой и конец последней пары"
      >
        <div className="space-y-2.5">
          {ORDERED_DAYS.map((dow) => {
            const day = snapshot.schedule.find((s) => s.dayOfWeek === dow) ?? {
              id: `d-${dow}`,
              dayOfWeek: dow,
              isClassDay: false,
              firstClassTime: '08:30',
              lastClassTime: '12:10',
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

      {/* Morning Prep Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-routines'}
        onClose={closeSheet}
        title="Утренние сборы"
        subtitle="Сколько времени тебе нужно с подъёма до выхода из дома"
      >
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Базовые сборы</p>
              <p className="text-[11px] text-[#8E8E93]">Одеться, взять вещи, выйти</p>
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
                        onSuccess: () => showToast(`Удалено: ${mod.title}`),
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
                    showToast('Добавлено в утренние сборы');
                  },
                }
              );
            }}
            className="rounded-2xl bg-black/50 border border-white/[0.08] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              placeholder="Добавить дело (напр. Кофе)"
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

      {/* Stops Sheet — split cleanly by direction */}
      <BottomSheet
        open={activeSheet === 'settings-stops'}
        onClose={closeSheet}
        title="Мои остановки"
        subtitle="Укажи остановки рядом с домом и колледжем"
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/50 p-1 border border-white/[0.07]">
            {(
              [
                { id: 'TO_COLLEGE', label: 'В колледж' },
                { id: 'TO_HOME', label: 'Домой' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  haptics.select();
                  setStopsDirTab(tab.id);
                }}
                className={`h-9 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer ${
                  stopsDirTab === tab.id ? 'bg-white text-black' : 'text-[#8E8E93]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {stopsForTab.length === 0 ? (
              <p className="text-[13px] text-[#8E8E93] text-center py-3">
                Пока нет остановок для этого направления. Добавь ниже.
              </p>
            ) : (
              stopsForTab.map((stop) => (
                <div
                  key={stop.id}
                  className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] px-3.5 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-white truncate">{stop.name}</p>
                    <p className="text-[12px] text-[#8E8E93] tabular-nums">
                      Пешком {stop.direction === 'TO_COLLEGE' ? stop.walkFromHomeMin : stop.walkFromCollegeMin} мин ·
                      №{stop.routeNumbers.join(', ')}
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
              ))
            )}
          </div>

          <div className="rounded-2xl bg-black/50 border border-white/[0.08] p-3.5 space-y-2.5">
            <p className="text-[12px] font-semibold text-white">Добавить из каталога Бишкека</p>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5E5E64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Поиск остановки или номера (напр. 105, Улан)"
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
                          direction: stopsDirTab,
                        },
                        { onSuccess: () => showToast(`Добавлена «${catStop.name}»`) }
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
                  lat: stopsDirTab === 'TO_COLLEGE' ? snapshot.user.homeLat : snapshot.user.collegeLat,
                  lng: stopsDirTab === 'TO_COLLEGE' ? snapshot.user.homeLng : snapshot.user.collegeLng,
                  walkFromHomeMin: newStopWalk,
                  walkFromCollegeMin: newStopWalk,
                  routeNumbers: routes,
                  direction: stopsDirTab,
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
            <p className="text-[12px] font-semibold text-white">Своя остановка</p>
            <input
              type="text"
              placeholder="Название остановки"
              value={newStopName}
              onChange={(e) => setNewStopName(e.target.value)}
              className="w-full h-10 rounded-xl bg-[#1B1B1F] px-3 text-[13px] text-white placeholder:text-[#5E5E64]"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl bg-[#1B1B1F] px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8E8E93]">Пешком (мин)</span>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={newStopWalk}
                  onChange={(e) => setNewStopWalk(Number(e.target.value) || 5)}
                  className="w-10 bg-transparent text-right text-[13px] font-semibold tabular-nums text-white"
                />
              </label>
              <input
                type="text"
                value={newStopRoutes}
                onChange={(e) => setNewStopRoutes(e.target.value)}
                className="h-9 rounded-xl bg-[#1B1B1F] px-3 text-[12px] text-white"
                placeholder="Номера: 105, 6"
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

      {/* Notifications Sheet — clean everyday language */}
      <BottomSheet
        open={activeSheet === 'settings-notifications'}
        onClose={closeSheet}
        title="Напоминания в Telegram"
        subtitle="Когда бот присылает будильник на завтра и предупреждает о выходе"
      >
        <div className="space-y-3">
          <label className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Вечернее напоминание</p>
              <p className="text-[11px] text-[#8E8E93]">Время будильника на завтра</p>
            </div>
            <input
              type="time"
              value={snapshot.user.eveningCheckinTime}
              onChange={(e) => {
                const nextVal = e.target.value;
                if (nextVal && nextVal !== snapshot.user.eveningCheckinTime) {
                  updateSettings.mutate(
                    { eveningCheckinTime: nextVal },
                    { onSuccess: () => showToast(`Напоминание в ${nextVal}`) }
                  );
                }
              }}
              className="bg-black border border-white/[0.12] rounded-xl px-2.5 py-1.5 text-[14px] font-semibold tabular-nums text-white [color-scheme:dark]"
            />
          </label>

          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-semibold text-white">Утреннее предупреждение</p>
              <p className="text-[11px] text-[#8E8E93]">За сколько минут до выхода написать</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Уменьшить время предупреждения"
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
                aria-label="Увеличить время предупреждения"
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
        </div>
      </BottomSheet>

      {/* Hidden Diagnostics & Test Mode Sheet */}
      <BottomSheet
        open={activeSheet === 'settings-providers'}
        onClose={closeSheet}
        title="Диагностика и тест-режим"
        subtitle="Служебная проверка живых данных и сценариев"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#1B1B1F] border border-white/[0.06] divide-y divide-white/[0.06]">
            {[
              { label: 'Погода (Open-Meteo)', status: snapshot.providerHealth.weather },
              { label: 'Транспорт (GPS Бишкек)', status: snapshot.providerHealth.transport },
              { label: 'Пробки (2GIS)', status: snapshot.providerHealth.traffic },
            ].map((item) => (
              <div key={item.label} className="px-3.5 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] text-white truncate">{item.label}</p>
                  {item.status.detail && (
                    <p className="text-[11px] text-[#8E8E93] truncate">{item.status.detail}</p>
                  )}
                </div>
                <span
                  className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    item.status.source !== 'simulator'
                      ? 'bg-[#32D74B]/15 text-[#32D74B]'
                      : 'bg-[#F5A623]/15 text-[#F5A623]'
                  }`}
                >
                  {item.status.source !== 'simulator' ? 'LIVE' : 'SIM'}
                </span>
              </div>
            ))}
          </div>

          <div>
            <p className="text-[12px] text-[#8E8E93] mb-2">Источник данных</p>
            <div className="grid grid-cols-2 gap-2">
              {(['AUTO', 'SIMULATOR'] as ProviderMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    haptics.select();
                    updateSettings.mutate(
                      { providerMode: mode },
                      { onSuccess: () => showToast(mode === 'AUTO' ? 'Живые данные' : 'Демо-режим') }
                    );
                  }}
                  className={`h-10 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                    snapshot.user.providerMode === mode
                      ? 'bg-white text-black border-white'
                      : 'bg-[#1B1B1F] text-white/85 border-white/[0.08]'
                  }`}
                >
                  {mode === 'AUTO' ? 'Живые данные' : 'Демо-режим'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[12px] text-[#8E8E93] mb-2">Проверить экран для времени дня</p>
            <div className="grid grid-cols-3 gap-2">
              {PHASES.map((ph) => (
                <button
                  key={ph ?? 'auto'}
                  type="button"
                  onClick={() => {
                    haptics.select();
                    updateSettings.mutate(
                      { phaseOverride: ph },
                      { onSuccess: () => showToast(`Экран: ${phaseLabel(ph)}`) }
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

          {snapshot.user.providerMode === 'SIMULATOR' && (
            <div>
              <p className="text-[12px] text-[#8E8E93] mb-2">Демо-сценарий</p>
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
          )}

          <button
            type="button"
            onClick={() => {
              haptics.light();
              updateSettings.mutate(
                { autoAlarmTagEnabled: !snapshot.user.autoAlarmTagEnabled },
                { onSuccess: () => showToast('Сохранено') }
              );
            }}
            className="w-full rounded-2xl bg-[#1B1B1F] border border-white/[0.06] p-3.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div className="pr-3">
              <p className="text-[13px] font-semibold text-white">Тег ALARM:HH:MM</p>
              <p className="text-[11px] text-[#8E8E93]">Для авто-будильника MacroDroid / Shortcuts</p>
            </div>
            <span
              className={`shrink-0 h-7 w-12 rounded-full p-1 transition-colors flex items-center ${
                snapshot.user.autoAlarmTagEnabled
                  ? 'bg-[#32D74B] justify-end'
                  : 'bg-white/15 justify-start'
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
