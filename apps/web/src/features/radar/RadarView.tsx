import type { CommuteSnapshotResponse, LiveMapVehicle } from '@headway/engine';
import { Bell, Clock, ExternalLink, Footprints, GraduationCap, Home, MapPin, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LiveTransitMap, type MapFocusPoint } from '../../components/ui/LiveTransitMap';
import { useCreateReminder } from '../../lib/api';
import { catchStatusLabel, crowdingBadge, haversineKm, pluralRu } from '../../lib/format';
import { haptics, openExternalLink } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';

interface RadarViewProps {
  snapshot: CommuteSnapshotResponse;
  isFetching: boolean;
}

export function RadarView({ snapshot }: RadarViewProps) {
  const directionOverride = useUiStore((s) => s.directionOverride);
  const setDirectionOverride = useUiStore((s) => s.setDirectionOverride);
  const showToast = useUiStore((s) => s.showToast);
  const createReminder = useCreateReminder();

  const activeDirection = directionOverride ?? snapshot.direction;
  const [routeFilter, setRouteFilter] = useState<string | null>(null);
  const [showAllBuses, setShowAllBuses] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<LiveMapVehicle | null>(null);
  const [focusPoint, setFocusPoint] = useState<MapFocusPoint | null>(null);

  // Deduplicated route list across active stops for clean filter pills.
  const myRoutes = useMemo(() => {
    const set = new Set<string>();
    for (const entry of snapshot.rankedStops) {
      for (const r of entry.stop.routeNumbers) set.add(r);
    }
    return Array.from(set).slice(0, 8);
  }, [snapshot.rankedStops]);

  const { visibleCount, showingFallbackAll } = useMemo(() => {
    const allLive = snapshot.liveVehicles ?? [];
    const hasTracked = allLive.some((v) => v.isTrackedRoute);
    const list = allLive.filter((v) => {
      if (routeFilter) return v.routeNumber === routeFilter;
      if (showAllBuses || !hasTracked) return true;
      return v.isTrackedRoute;
    });
    return {
      visibleCount: list.length,
      showingFallbackAll: !routeFilter && !showAllBuses && !hasTracked && list.length > 0,
    };
  }, [snapshot.liveVehicles, routeFilter, showAllBuses]);

  const selectedBusMeta = useMemo(() => {
    if (!selectedVehicle) return null;
    const refStop = snapshot.rankedStops[0]?.stop ?? snapshot.stops[0] ?? null;
    if (!refStop) return null;
    const distKm = haversineKm(selectedVehicle.lat, selectedVehicle.lng, refStop.lat, refStop.lng);
    const speedKmh = Math.max(15, selectedVehicle.speedKmh || 20);
    const etaMin = Math.max(1, Math.round(((distKm * 1.28) / speedKmh) * 60));
    return {
      stopName: refStop.name,
      distKm: Math.round(distKm * 10) / 10,
      etaMin,
    };
  }, [selectedVehicle, snapshot.rankedStops, snapshot.stops]);

  const focusOn = (lat: number, lng: number, zoom = 15) => {
    haptics.light();
    setFocusPoint({ lat, lng, zoom, nonce: Date.now() });
  };

  return (
    <div className="space-y-3.5">
      {/* Header + Direction Switcher */}
      <header className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-white">Карта</h1>
          <p className="text-[12px] text-[#8E8E93] tabular-nums truncate">
            {pluralRu(visibleCount, 'автобус', 'автобуса', 'автобусов')}
            {showingFallbackAll ? ' в городе' : ' на линии'} · {snapshot.bishkekTime}
          </p>
        </div>

        <div className="shrink-0 rounded-full bg-[#121214] border border-white/[0.08] p-0.5 flex items-center">
          {(
            [
              { id: 'TO_COLLEGE', label: 'В колледж' },
              { id: 'TO_HOME', label: 'Домой' },
            ] as const
          ).map((dir) => {
            const active = activeDirection === dir.id;
            return (
              <button
                key={dir.id}
                type="button"
                onClick={() => {
                  if (active) return;
                  haptics.select();
                  setDirectionOverride(dir.id);
                }}
                className={`h-8 px-3 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-white text-black' : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {dir.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Route Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
        <button
          type="button"
          onClick={() => {
            haptics.select();
            setRouteFilter(null);
            setShowAllBuses(false);
          }}
          className={`shrink-0 h-8 px-3 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
            !routeFilter && !showAllBuses
              ? 'bg-white text-black border-white'
              : 'bg-[#121214] text-[#C8CBD1] border-white/[0.08]'
          }`}
        >
          Мои маршруты
        </button>
        <button
          type="button"
          onClick={() => {
            haptics.select();
            setRouteFilter(null);
            setShowAllBuses(true);
          }}
          className={`shrink-0 h-8 px-3 rounded-full text-[12px] font-semibold border cursor-pointer transition-colors ${
            !routeFilter && showAllBuses
              ? 'bg-white text-black border-white'
              : 'bg-[#121214] text-[#C8CBD1] border-white/[0.08]'
          }`}
        >
          Все автобусы
        </button>
        {myRoutes.map((route) => {
          const active = routeFilter === route;
          return (
            <button
              key={route}
              type="button"
              onClick={() => {
                haptics.select();
                setRouteFilter(active ? null : route);
              }}
              className={`shrink-0 h-8 px-3 rounded-full text-[12px] font-semibold tabular-nums border cursor-pointer transition-colors ${
                active
                  ? 'bg-[#F5A623] text-black border-[#F5A623]'
                  : 'bg-[#121214] text-white/85 border-white/[0.08]'
              }`}
            >
              №{route}
            </button>
          );
        })}
      </div>

      {/* Interactive Dark OLED Bishkek Transit Map */}
      <section className="relative w-full h-[46dvh] min-h-[300px] max-h-[430px] rounded-[26px] overflow-hidden border border-white/[0.09]">
        <LiveTransitMap
          snapshot={snapshot}
          routeFilter={routeFilter}
          showAllBuses={showAllBuses}
          selectedVehicleId={selectedVehicle?.id ?? null}
          onSelectVehicle={(veh) => {
            haptics.light();
            setSelectedVehicle(veh);
            setFocusPoint({ lat: veh.lat, lng: veh.lng, zoom: 15, nonce: Date.now() });
          }}
          focusPoint={focusPoint}
        />

        {/* Quick center buttons: Home & College */}
        <div className="absolute right-3 bottom-3 z-[400] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => focusOn(snapshot.user.homeLat, snapshot.user.homeLng, 15)}
            aria-label="Показать дом на карте"
            className="w-9 h-9 rounded-full bg-[#141417]/90 border border-white/[0.14] text-white flex items-center justify-center shadow-lg active:scale-95 cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => focusOn(snapshot.user.collegeLat, snapshot.user.collegeLng, 15)}
            aria-label="Показать колледж на карте"
            className="w-9 h-9 rounded-full bg-[#141417]/90 border border-white/[0.14] text-[#F5A623] flex items-center justify-center shadow-lg active:scale-95 cursor-pointer"
          >
            <GraduationCap className="w-4 h-4" />
          </button>
        </div>

        {/* Floating selected bus info card with real distance/ETA & 1-tap reminder */}
        {selectedVehicle && (
          <div className="absolute left-3 bottom-3 right-14 z-[400] rounded-2xl bg-[#141417]/95 border border-white/[0.14] px-3.5 py-2.5 shadow-xl space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-white tabular-nums">
                  Автобус №{selectedVehicle.routeNumber}
                  {selectedBusMeta ? ` · ~${selectedBusMeta.etaMin} мин` : ''}
                </p>
                <p className="text-[11px] text-[#8E8E93] tabular-nums truncate">
                  {selectedBusMeta
                    ? `${selectedBusMeta.distKm} км до «${selectedBusMeta.stopName}»`
                    : `Скорость ~${selectedVehicle.speedKmh} км/ч`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Закрыть карточку автобуса"
                onClick={() => setSelectedVehicle(null)}
                className="w-8 h-8 rounded-full bg-white/10 text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedBusMeta && selectedBusMeta.etaMin >= 3 && (
              <button
                type="button"
                onClick={() => {
                  haptics.medium();
                  const remindAt = new Date(
                    Date.now() + Math.max(1, selectedBusMeta.etaMin - 3) * 60_000
                  ).toISOString();
                  createReminder.mutate(
                    {
                      kind: 'MORNING_LEAVE',
                      scheduledFor: remindAt,
                      message: `Автобус №${selectedVehicle.routeNumber} подходит к «${selectedBusMeta.stopName}» — пора выходить.`,
                    },
                    {
                      onSuccess: () => {
                        haptics.success();
                        showToast(`Напомню за 3 мин до №${selectedVehicle.routeNumber}`);
                      },
                    }
                  );
                }}
                className="w-full h-8 rounded-xl bg-[#F5A623] text-black text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                Напомнить перед прибытием
              </button>
            )}
          </div>
        )}
      </section>

      {/* Nearest Stops & Live Arrivals */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[15px] font-semibold text-white">Ближайшие остановки</h2>
          <button
            type="button"
            onClick={() => {
              haptics.light();
              openExternalLink(snapshot.yandexGoUrl);
            }}
            className="text-[12px] font-medium text-[#F5A623] inline-flex items-center gap-1 cursor-pointer"
          >
            Яндекс Go
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        {snapshot.rankedStops.map((entry, idx) => (
          <section
            key={entry.stop.id}
            className="rounded-[22px] bg-[#121214] border border-white/[0.06] p-3.5 space-y-2.5"
          >
            <button
              type="button"
              onClick={() => focusOn(entry.stop.lat, entry.stop.lng, 16)}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <MapPin
                    className={`w-4 h-4 shrink-0 ${idx === 0 ? 'text-[#F5A623]' : 'text-[#8E8E93]'}`}
                  />
                  <span className="text-[15px] font-semibold text-white truncate">
                    {entry.stop.name}
                  </span>
                </div>
                <p className="text-[12px] text-[#8E8E93] mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Footprints className="w-3.5 h-3.5" />
                  <span>{entry.adjustedWalkMin} мин пешком</span>
                  <span>·</span>
                  <span>№{entry.stop.routeNumbers.join(', ')}</span>
                </p>
              </div>
              {idx === 0 && (
                <span className="shrink-0 rounded-full bg-[#F5A623]/15 text-[#F5A623] px-2.5 py-1 text-[11px] font-semibold">
                  Удобнее
                </span>
              )}
            </button>

            <div className="space-y-1.5">
              {entry.arrivals.length === 0 ? (
                <p className="text-[12px] text-[#8E8E93] py-1">
                  Сейчас рядом нет подходящих рейсов.
                </p>
              ) : (
                entry.arrivals.slice(0, 3).map((veh) => {
                  const crowd = crowdingBadge(veh.crowdingLevel);
                  const catchInfo = catchStatusLabel(veh.catchStatus);
                  const liveMatch = (snapshot.liveVehicles ?? []).find(
                    (lv) => lv.routeNumber === veh.routeNumber
                  );
                  return (
                    <button
                      key={veh.vehicleKey}
                      type="button"
                      onClick={() => {
                        if (liveMatch) {
                          setSelectedVehicle(liveMatch);
                          focusOn(liveMatch.lat, liveMatch.lng, 15);
                        } else {
                          focusOn(entry.stop.lat, entry.stop.lng, 15);
                        }
                      }}
                      className="w-full rounded-2xl bg-black/45 border border-white/[0.05] px-3 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.99] cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${crowd.dotClass}`} />
                        <span className="text-[15px] font-bold tabular-nums text-white">
                          №{veh.routeNumber}
                        </span>
                        <span className="text-[12px] text-[#8E8E93]">{crowd.label}</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${catchInfo.className}`}
                        >
                          {catchInfo.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="text-[14px] font-bold text-[#F5A623] inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {Math.round(veh.etaMinutes)} мин
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
