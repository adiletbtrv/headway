import type { CommuteSnapshotResponse, ScoredBusOption } from '@headway/engine';
import { ChevronDown, Clock, ExternalLink, Footprints, MapPin } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { MicroProgress } from '../../components/ui/MicroProgress';
import { catchStatusLabel, crowdingBadge } from '../../lib/format';
import { haptics, openExternalLink } from '../../lib/telegram';
import { useUiStore } from '../../store/ui-store';

interface RadarViewProps {
  snapshot: CommuteSnapshotResponse;
  isFetching: boolean;
}

export function RadarView({ snapshot, isFetching }: RadarViewProps) {
  const directionOverride = useUiStore((s) => s.directionOverride);
  const setDirectionOverride = useUiStore((s) => s.setDirectionOverride);

  const activeDirection = directionOverride ?? snapshot.direction;
  const [selectedVehicleKey, setSelectedVehicleKey] = useState<string | null>(
    snapshot.bestOption?.vehicleKey ?? null
  );

  const allOptions = snapshot.rankedStops.flatMap((s) => s.arrivals);
  const selectedOption: ScoredBusOption | null =
    allOptions.find((o) => o.vehicleKey === selectedVehicleKey) ?? snapshot.bestOption ?? null;

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2 px-1">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-white">Радар остановок</h1>
          <p className="text-[12px] text-[#8E8E93] tabular-nums">
            Бишкек · {snapshot.bishkekTime}
            {isFetching ? ' · обновление...' : ''}
          </p>
        </div>
        <span className="rounded-full bg-[#121214] border border-white/[0.08] px-3 py-1 text-[11px] font-semibold text-[#F5A623] tabular-nums">
          {snapshot.providerHealth.transport.source === 'live' ? 'LIVE GPS' : 'SIM 15с'}
        </span>
      </header>

      {/* Segmented direction switch */}
      <div className="rounded-full bg-[#121214] border border-white/[0.08] p-1 flex items-center">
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
                haptics.select();
                setDirectionOverride(dir.id);
              }}
              className="relative flex-1 h-10 rounded-full text-[13px] font-semibold cursor-pointer transition-colors"
            >
              {active && (
                <motion.span
                  layoutId="radar-dir-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-full bg-white/[0.12]"
                />
              )}
              <span className={`relative z-10 ${active ? 'text-white' : 'text-[#8E8E93]'}`}>
                {dir.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Expandable Door-to-Classroom Timeline for currently selected bus */}
      {selectedOption && (
        <section className="rounded-[24px] bg-[#121214] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#8E8E93]">
                Маршрут до двери · №{selectedOption.routeNumber}
              </p>
              <p className="text-[16px] font-semibold text-white mt-0.5 tabular-nums">
                Прибытие ~{selectedOption.predictedArrivalTime} (
                {Math.round(selectedOption.doorToDoorMin)} мин)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                haptics.light();
                openExternalLink(selectedOption.yandexGoUrl);
              }}
              className="h-9 px-3 rounded-full bg-white/[0.08] text-[#F5A623] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Go
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              { label: 'Пешком', val: `${selectedOption.adjustedWalkMin}м` },
              { label: 'Ждать', val: `${Math.round(selectedOption.waitAtStopMin)}м` },
              { label: 'Автобус', val: `${selectedOption.rideMin}м` },
              {
                label: activeDirection === 'TO_COLLEGE' ? 'Корпус' : 'До дома',
                val: `${selectedOption.campusWalkMin}м`,
              },
            ].map((seg) => (
              <div
                key={seg.label}
                className="rounded-xl bg-black/50 border border-white/[0.05] py-2 px-1"
              >
                <p className="text-[10px] text-[#8E8E93]">{seg.label}</p>
                <p className="text-[14px] font-bold tabular-nums text-white mt-0.5">{seg.val}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ranked stops list */}
      <div className="space-y-3">
        {snapshot.rankedStops.map((entry, idx) => (
          <section
            key={entry.stop.id}
            className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#F5A623] shrink-0" strokeWidth={1.8} />
                  <h2 className="text-[15px] font-semibold text-white truncate">
                    {entry.stop.name}
                  </h2>
                </div>
                <p className="text-[12px] text-[#8E8E93] mt-1 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Footprints className="w-3.5 h-3.5" />
                    {entry.adjustedWalkMin} мин пешком
                  </span>
                  <span>·</span>
                  <span>№ {entry.stop.routeNumbers.join(', ')}</span>
                </p>
              </div>

              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                  idx === 0
                    ? 'bg-[#F5A623]/15 text-[#F5A623]'
                    : 'bg-white/[0.08] text-white/85'
                }`}
              >
                {entry.score}/100{idx === 0 ? ' · Топ' : ''}
              </span>
            </div>

            <MicroProgress value={entry.score} tone={idx === 0 ? 'amber' : 'free'} />

            <div className="space-y-2 pt-0.5">
              {entry.arrivals.length === 0 ? (
                <p className="text-[13px] text-[#8E8E93] py-2">
                  Нет ближайших машин в этом направлении.
                </p>
              ) : (
                entry.arrivals.slice(0, 4).map((veh) => {
                  const crowd = crowdingBadge(veh.crowdingLevel);
                  const catchInfo = catchStatusLabel(veh.catchStatus);
                  const isSelected = selectedOption?.vehicleKey === veh.vehicleKey;

                  return (
                    <button
                      key={veh.vehicleKey}
                      type="button"
                      onClick={() => {
                        haptics.light();
                        setSelectedVehicleKey(veh.vehicleKey);
                      }}
                      className={`w-full rounded-[18px] px-3.5 py-3 border text-left transition-colors active:scale-[0.98] cursor-pointer ${
                        isSelected
                          ? 'bg-white/[0.07] border-[#F5A623]/45'
                          : 'bg-black/40 border-white/[0.05] hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${crowd.dotClass}`} />
                          <span className="text-[16px] font-bold tabular-nums text-white">
                            №{veh.routeNumber}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${catchInfo.className}`}
                          >
                            {catchInfo.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[14px] font-bold tabular-nums text-[#F5A623] inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {Math.round(veh.etaMinutes)}м
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-[#8E8E93] transition-transform ${
                              isSelected ? 'rotate-180 text-white' : ''
                            }`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[12px] text-[#8E8E93] mt-1.5 tabular-nums">
                        <span>
                          {veh.headwayGapMin !== null
                            ? `интервал ${veh.headwayGapMin} мин · ${crowd.label.toLowerCase()}`
                            : crowd.label.toLowerCase()}
                        </span>
                        <span>~{veh.predictedArrivalTime}</span>
                      </div>

                      <AnimatePresence initial={false}>
                        {isSelected && (
                          <motion.p
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="text-[12px] text-white/80 mt-2 pt-2 border-t border-white/[0.06] leading-snug overflow-hidden"
                          >
                            {veh.reasonText}
                          </motion.p>
                        )}
                      </AnimatePresence>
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
