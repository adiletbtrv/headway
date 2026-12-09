import { motion } from 'motion/react';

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

export function MicroProgress({ value, tone = 'amber' }: MicroProgressProps) {
  const clamped = Math.min(100, Math.max(4, Math.round(value)));

  return (
    <div
      className="h-[3px] w-full rounded-full bg-[#262629] overflow-hidden"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <motion.div
        className={`h-full rounded-full ${TONE_COLOR[tone]}`}
        initial={false}
        animate={{ width: `${clamped}%` }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      />
    </div>
  );
}
