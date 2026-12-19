import { Clock3, Compass, Map as MapIcon, User } from 'lucide-react';
import { motion } from 'motion/react';
import { memo } from 'react';
import { haptics } from '../../lib/telegram';
import type { NavTab } from '../../store/ui-store';

interface GlassDockProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
}

const PRIMARY_TABS: { id: Exclude<NavTab, 'settings'>; label: string; Icon: typeof Compass }[] = [
  { id: 'dashboard', label: 'Сегодня', Icon: Compass },
  { id: 'radar', label: 'Карта', Icon: MapIcon },
  { id: 'departure', label: 'Дорога', Icon: Clock3 },
];

export const GlassDock = memo(function GlassDock({ activeTab, onSelect }: GlassDockProps) {
  const handleSelect = (tab: NavTab) => {
    if (tab !== activeTab) {
      haptics.select();
      onSelect(tab);
    }
  };

  return (
    <nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 z-40 pointer-events-none"
      style={{
        background: 'linear-gradient(to top, #000000 38%, rgba(0,0,0,0.72) 72%, transparent 100%)',
        paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
        paddingTop: '18px',
      }}
    >
      <div className="max-w-[430px] mx-auto px-4 flex items-center gap-3">
        {/* Left 3-tab frosted glass pill with clear Russian labels */}
        <div className="pointer-events-auto glass-surface h-[62px] flex-1 rounded-full p-1.5 flex items-center justify-between shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
          {PRIMARY_TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                aria-label={label}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex-1 h-full rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
              >
                {isActive && (
                  <motion.span
                    layoutId="dock-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-white/[0.12]"
                  />
                )}
                <Icon
                  className={`relative z-10 w-[19px] h-[19px] transition-colors ${
                    isActive ? 'text-white' : 'text-[#8E8E93]'
                  }`}
                  strokeWidth={isActive ? 2.1 : 1.75}
                />
                <span
                  className={`relative z-10 text-[10px] font-medium leading-none transition-colors ${
                    isActive ? 'text-white' : 'text-[#8E8E93]'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right detached circular Profile button */}
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          aria-label="Профиль и настройки"
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`pointer-events-auto glass-surface w-[62px] h-[62px] rounded-full flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer transition-all active:scale-95 shadow-[0_12px_36px_rgba(0,0,0,0.65)] ${
            activeTab === 'settings'
              ? 'ring-1 ring-white/30 bg-white/[0.14] text-white'
              : 'text-[#8E8E93] hover:text-white'
          }`}
        >
          <User className="w-[19px] h-[19px]" strokeWidth={activeTab === 'settings' ? 2.1 : 1.75} />
          <span className="text-[10px] font-medium leading-none">Профиль</span>
        </button>
      </div>
    </nav>
  );
});
