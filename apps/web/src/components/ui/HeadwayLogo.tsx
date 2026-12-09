interface HeadwayLogoProps {
  size?: number;
  variant?: 'mark' | 'badge';
  pulseDot?: boolean;
  className?: string;
}

export function HeadwayLogo({
  size = 24,
  variant = 'mark',
  pulseDot = false,
  className = '',
}: HeadwayLogoProps) {
  const svg = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={variant === 'badge' ? Math.round(size * 0.72) : size}
      height={variant === 'badge' ? Math.round(size * 0.72) : size}
      fill="none"
      aria-hidden="true"
      className={variant === 'mark' ? `shrink-0 ${className}` : 'shrink-0'}
    >
      <rect x="25" y="25" width="9.5" height="50" rx="4.75" fill="#FFFFFF" />
      <rect x="25" y="45.25" width="23" height="9.5" rx="4.75" fill="#FFFFFF" />
      <circle
        cx="56.75"
        cy="50"
        r="4.75"
        fill="#F5A623"
        className={pulseDot ? 'animate-pulse' : undefined}
      />
      <rect x="65.5" y="25" width="9.5" height="50" rx="4.75" fill="#FFFFFF" />
    </svg>
  );

  if (variant === 'badge') {
    return (
      <div
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.24) }}
        className={`inline-flex items-center justify-center bg-black border border-white/[0.08] shrink-0 ${className}`}
        aria-hidden="true"
      >
        {svg}
      </div>
    );
  }

  return svg;
}
