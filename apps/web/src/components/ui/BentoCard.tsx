import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { haptics } from '../../lib/telegram';
import { MicroProgress, type ProgressTone } from './MicroProgress';

interface BentoCardProps {
  icon: ReactNode;
  badge?: string;
  badgeClassName?: string;
  title: string;
  primaryStat: string;
  secondaryStat: string;
  secondaryClassName?: string;
  progress: number;
  progressTone?: ProgressTone;
  onClick: () => void;
  delayIndex?: number;
}

export function BentoCard({
  icon,
  badge,
  badgeClassName = 'bg-white/[0.12] text-white',
  title,
  primaryStat,
  secondaryStat,
  secondaryClassName = 'text-[#F5A623]',
  progress,
  progressTone = 'amber',
  onClick,
  delayIndex = 0,
}: BentoCardProps) {
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        type: 'spring',
        stiffness: 420,
        damping: 34,
        mass: 0.8,
        delay: delayIndex * 0.04,
      }}
      onClick={() => {
        haptics.light();
        onClick();
      }}
      className="w-full rounded-[24px] bg-[#121214] hover:bg-[#19191D] border border-white/[0.06] p-4 min-h-[162px] flex flex-col justify-between text-left transition-colors active:scale-[0.97] cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <div className="text-white/95 shrink-0">{icon}</div>
        {badge && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] shrink-0 ${badgeClassName}`}
          >
            {badge}
          </span>
        )}
      </div>

      <div className="mt-3 mb-3">
        <p className="text-[15px] font-semibold leading-[1.25] text-white line-clamp-2">
          {title}
        </p>
      </div>

      <div className="w-full space-y-2.5">
        <div className="flex items-baseline justify-between gap-1.5 w-full">
          <span className="text-[22px] font-bold leading-none tabular-nums text-white truncate">
            {primaryStat}
          </span>
          <span
            className={`text-[13px] font-medium tabular-nums shrink-0 ${secondaryClassName}`}
          >
            {secondaryStat}
          </span>
        </div>
        <MicroProgress value={progress} tone={progressTone} />
      </div>
    </motion.button>
  );
}
