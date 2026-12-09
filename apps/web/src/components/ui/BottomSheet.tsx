import { X } from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { haptics, useTelegramBackButton } from '../../lib/telegram';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function BottomSheet({ open, onClose, title, subtitle, children }: BottomSheetProps) {
  useTelegramBackButton(open, onClose);
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/78"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 460, damping: 38, mass: 0.8 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.3 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 80 || info.velocity.y > 380) {
                haptics.light();
                onClose();
              }
            }}
            className="relative z-10 w-full max-w-[430px] max-h-[86dvh] flex flex-col rounded-t-[28px] bg-[#141417] border-t border-x border-white/[0.10] shadow-[0_-16px_48px_rgba(0,0,0,0.85)]"
            style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}
          >
            {/* Drag-to-dismiss strictly scoped to top grabber + header so inputs and scrolling never get hijacked */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="touch-none select-none shrink-0"
            >
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-white/20" />
              </div>

              <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3.5 border-b border-white/[0.06]">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold text-white leading-tight">{title}</h2>
                  {subtitle && (
                    <p className="text-[12px] text-[#8E8E93] mt-0.5 leading-snug">{subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    haptics.light();
                    onClose();
                  }}
                  aria-label="Закрыть"
                  className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-[#8E8E93] hover:text-white active:scale-90 transition-transform cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto overscroll-contain px-5 pt-4 pb-2 scrollbar-none">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
