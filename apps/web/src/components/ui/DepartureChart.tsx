import type { DepartureSlot } from '@headway/engine';
import { motion } from 'motion/react';
import { haptics } from '../../lib/telegram';

interface DepartureChartProps {
  slots: DepartureSlot[];
  selectedOffsetMin: number;
  onSelect: (offsetMin: number) => void;
}

export function DepartureChart({ slots, selectedOffsetMin, onSelect }: DepartureChartProps) {
  const maxRide = Math.max(...slots.map((s) => s.predictedRideMin), 35);
  const minRide = Math.min(...slots.map((s) => s.predictedRideMin), 15);
  const span = Math.max(10, maxRide - minRide + 8);

  return (
    <div className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[12px] font-medium text-[#8E8E93]">
          Время в дороге по слотам (15 мин)
        </span>
        <span className="text-[11px] font-semibold text-[#F5A623]">● Лучший слот</span>
      </div>

      <div
        className="flex items-end justify-between gap-1.5 h-[148px] pt-5 pb-1"
        role="listbox"
        aria-label="Слоты выезда домой"
      >
        {slots.map((slot, idx) => {
          const heightPct = Math.round(
            24 + ((slot.predictedRideMin - (minRide - 4)) / span) * 72
          );
          const isSelected = slot.offsetMin === selectedOffsetMin;
          const isPacked = slot.predictedCrowdingLevel === 'PACKED';

          const barBg = slot.isRecommended
            ? 'bg-[#F5A623] shadow-[0_0_18px_rgba(245,166,35,0.4)]'
            : isSelected
              ? 'bg-white/80'
              : 'bg-[#2A2A30] hover:bg-[#373740]';

          return (
            <button
              key={slot.offsetMin}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-label={`Выход ${slot.departureTime}, в дороге ${slot.predictedRideMin} мин`}
              onClick={() => {
                haptics.select();
                onSelect(slot.offsetMin);
              }}
              className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer"
            >
              <span
                className={`text-[10px] font-semibold tabular-nums transition-opacity ${
                  isSelected || slot.isRecommended
                    ? 'text-white opacity-100'
                    : 'text-[#8E8E93] opacity-70'
                }`}
              >
                {slot.predictedRideMin}
              </span>

              <div className="w-full flex-1 flex items-end justify-center">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.min(100, Math.max(20, heightPct))}%` }}
                  transition={{
                    type: 'spring',
                    stiffness: 360,
                    damping: 30,
                    delay: idx * 0.02,
                  }}
                  className={`relative w-full max-w-[22px] rounded-t-[8px] rounded-b-[4px] overflow-hidden transition-all ${barBg} ${
                    isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121214]' : ''
                  }`}
                >
                  {isPacked && !slot.isRecommended && (
                    <span className="absolute inset-x-0 top-0 h-1 bg-[#FF453A]" />
                  )}
                </motion.div>
              </div>

              <span
                className={`text-[10px] tabular-nums ${
                  isSelected || slot.isRecommended
                    ? 'text-white font-semibold'
                    : 'text-[#6E6E74]'
                }`}
              >
                {idx % 2 === 0 ? slot.departureTime.slice(0, 5) : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
