import type { WeatherCondition } from '@headway/engine';
import { ArrowLeftRight, Plus, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { useId } from 'react';
import { haptics } from '../../lib/telegram';
import { HeadwayLogo } from './HeadwayLogo';
import { NumberTicker } from './NumberTicker';

export type HeroLiveMode = 'LIVE' | 'DEPOT' | 'SIM';

interface HeroCardProps {
  liveMode: HeroLiveMode;
  onStatusClick: () => void;
  onQuickToggle: () => void;
  isRefreshing: boolean;
  avatarUrl: string | null;
  initials: string;
  eyebrow: string;
  primaryMetric: string;
  subCaption: string;
  onPlusClick: () => void;
  plusAriaLabel: string;
  weatherCondition: WeatherCondition;
  directionLabel: string;
}

const AMBIENT_TINT: Record<WeatherCondition, string> = {
  CLEAR: 'rgba(245, 166, 35, 0.05)',
  CLOUDY: 'rgba(180, 186, 196, 0.05)',
  RAIN: 'rgba(96, 145, 198, 0.09)',
  SNOW: 'rgba(185, 210, 240, 0.10)',
  ICE: 'rgba(160, 198, 238, 0.11)',
};

export function HeroCard({
  liveMode,
  onStatusClick,
  onQuickToggle,
  isRefreshing,
  avatarUrl,
  initials,
  eyebrow,
  primaryMetric,
  subCaption,
  onPlusClick,
  plusAriaLabel,
  weatherCondition,
  directionLabel,
}: HeroCardProps) {
  const filterId = useId();

  return (
    <motion.section
      layout
      className="relative overflow-hidden rounded-[28px] min-h-[200px] px-5 py-[18px] flex flex-col justify-between border border-white/[0.08]"
      style={{
        background: `
          radial-gradient(125% 95% at 88% 8%, rgba(112, 115, 122, 0.42) 0%, rgba(44, 46, 51, 0.28) 42%, rgba(16, 17, 20, 0.92) 100%),
          linear-gradient(128deg, #2b2d32 0%, #1d1f23 36%, #282a2f 54%, #15161a 78%, #0e0f12 100%)
        `,
      }}
      aria-label="Главный статус поездки"
    >
      {/* Procedural sand-dune ridges + high-frequency monochrome grain */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 400 220"
      >
        <defs>
          <filter id={filterId}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="4"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <linearGradient id={`${filterId}-ridge`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="48%" stopColor="#000000" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M-20 155 C 55 110, 125 65, 200 72 C 275 79, 325 32, 420 14 L 420 230 L -20 230 Z"
          fill={`url(#${filterId}-ridge)`}
          opacity="0.6"
        />
        <path
          d="M-20 205 C 75 155, 145 125, 235 128 C 310 130, 350 85, 420 68 L 420 230 L -20 230 Z"
          fill="#0b0c0e"
          opacity="0.35"
        />
        <rect
          width="400"
          height="220"
          filter={`url(#${filterId})`}
          opacity="0.44"
          style={{ mixBlendMode: 'overlay' }}
        />
      </svg>

      {/* Subtle weather ambient tint */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(90% 80% at 12% 100%, ${AMBIENT_TINT[weatherCondition]}, transparent 68%)`,
        }}
      />

      {/* Top row: Brand + live/sim pill on left; direction/refresh + avatar on right */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <HeadwayLogo variant="mark" size={20} pulseDot={isRefreshing} />
            <span className="text-[18px] leading-none font-semibold tracking-[-0.015em] text-white">
              Headway
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              haptics.light();
              onStatusClick();
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/35 border border-white/[0.12] px-2.5 py-1 text-[10px] font-semibold tracking-[0.06em] uppercase text-white/90 active:scale-95 transition-transform cursor-pointer backdrop-blur-md"
            aria-label="Режим провайдеров и симулятор"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                liveMode === 'LIVE'
                  ? 'bg-[#32D74B]'
                  : liveMode === 'DEPOT'
                    ? 'bg-[#8E8E93]'
                    : 'bg-[#F5A623]'
              }`}
            />
            {liveMode === 'LIVE' ? 'LIVE' : liveMode === 'DEPOT' ? 'ДЕПО' : 'SIM'}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              haptics.light();
              onQuickToggle();
            }}
            className="w-[38px] h-[38px] rounded-full bg-white/[0.12] border border-white/[0.12] backdrop-blur-md flex items-center justify-center text-white/90 active:scale-95 transition-transform cursor-pointer"
            title={directionLabel}
            aria-label={`Сменить направление: ${directionLabel}`}
          >
            {isRefreshing ? (
              <RefreshCw className="w-[17px] h-[17px] animate-spin" strokeWidth={1.8} />
            ) : (
              <ArrowLeftRight className="w-[17px] h-[17px]" strokeWidth={1.8} />
            )}
          </button>

          <div
            className="w-[40px] h-[40px] rounded-full overflow-hidden border border-white/[0.18] bg-[#1C1D22] flex items-center justify-center text-[13px] font-semibold text-white/90 shrink-0"
            aria-label="Профиль пользователя"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Аватар"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
        </div>
      </div>

      {/* Bottom row: Micro-label + Giant primary metric + inline sub-caption + circular '+' button */}
      <div className="relative z-10 mt-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.09em] text-[#B5B8BE] mb-1.5">
          {eyebrow}
        </p>
        <div className="flex items-center gap-3 flex-nowrap">
          <NumberTicker
            value={primaryMetric}
            className="text-[42px] sm:text-[44px] leading-[1.02] font-bold tracking-[-0.03em] text-white shrink-0"
          />

          <button
            type="button"
            onClick={() => {
              haptics.medium();
              onPlusClick();
            }}
            className="w-[36px] h-[36px] rounded-full bg-white/[0.16] border border-white/[0.14] backdrop-blur-md flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer shrink-0"
            aria-label={plusAriaLabel}
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} />
          </button>

          {subCaption && (
            <span className="text-[13px] font-medium text-[#C8CBD1] tabular-nums ml-auto truncate">
              {subCaption}
            </span>
          )}
        </div>
      </div>
    </motion.section>
  );
}
