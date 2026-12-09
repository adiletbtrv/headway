import { memo } from 'react';

interface NumberTickerProps {
  value: string;
  className?: string;
}

export const NumberTicker = memo(function NumberTicker({
  value,
  className = '',
}: NumberTickerProps) {
  return (
    <span className={`inline-flex align-baseline tabular-nums ${className}`}>
      {value}
    </span>
  );
});
