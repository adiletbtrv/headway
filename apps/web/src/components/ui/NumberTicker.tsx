import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface NumberTickerProps {
  value: string;
  className?: string;
}

export function NumberTicker({ value, className = '' }: NumberTickerProps) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <span className={`inline-flex align-baseline tabular-nums ${className}`}>{value}</span>;
  }

  return (
    <span className={`inline-flex overflow-hidden align-baseline tabular-nums ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -14, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}
          className="inline-block"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
