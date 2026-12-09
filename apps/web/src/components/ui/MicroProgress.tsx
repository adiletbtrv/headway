import { memo } from 'react';

export type ProgressTone = 'amber' | 'free' | 'alert';

interface MicroProgressProps {
  value: number;
  tone?: ProgressTone;
}

const TONE_COLOR: Record<ProgressTone, string> = {
  amber: 'bg-[#F5A623]',
  free: 'bg-[#32D74B]',
  alert: 'bg-[#FF453A]',
};

export const MicroProgress = memo(function MicroProgress({
  value,
  tone = 'amber',
}: MicroProgressProps) {
  const clamped = Math.min(100, Math.max(4, Math.round(value)));

  return (
    <div
      className="h-[3px] w-full rounded-full bg-[#262629] overflow-hidden"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ease-out ${TONE_COLOR[tone]}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
});
