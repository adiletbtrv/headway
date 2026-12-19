import type { CommuteSnapshotResponse } from '@headway/engine';
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Clock,
  Home,
  MapPin,
  SlidersHorizontal,
} from 'lucide-react';
import { HeadwayLogo } from '../../components/ui/HeadwayLogo';
import { formatScheduleSummary } from '../../lib/format';
import { getTelegramUserDisplay, haptics } from '../../lib/telegram';
import { useUiStore, type ActiveSheet } from '../../store/ui-store';
import { SettingsSheets } from './SettingsSheets';

interface SettingsViewProps {
  snapshot: CommuteSnapshotResponse;
}

export function SettingsView({ snapshot }: SettingsViewProps) {
  const openSheet = useUiStore((s) => s.openSheet);
  const userDisplay = getTelegramUserDisplay(snapshot.user.firstName);

  const scheduleSummary = formatScheduleSummary(snapshot.schedule);
  const enabledModules = snapshot.routineModules.filter((m) => m.isEnabled && m.durationMin > 0);
  const totalPrepMin =
    snapshot.user.basePrepMin + enabledModules.reduce((acc, m) => acc + m.durationMin, 0);
  const enabledNames = enabledModules.map((m) => m.title);
  const prepSummary =
    enabledNames.length > 0
      ? `База ${snapshot.user.basePrepMin}м · ${enabledNames.slice(0, 2).join(', ')}`
      : `Только базовые сборы (${snapshot.user.basePrepMin}м)`;

  const routeRows: {
    sheet: ActiveSheet;
    icon: typeof Home;
    title: string;
    subtitle: string;
    value: string;
  }[] = [
    {
      sheet: 'settings-places',
      icon: Home,
      title: 'Дом и место учёбы',
      subtitle: snapshot.user.collegeName,
      value: 'Изменить',
    },
    {
      sheet: 'settings-schedule',
      icon: CalendarDays,
      title: 'Расписание пар',
      subtitle: 'Учебные дни и время занятий',
      value: scheduleSummary,
    },
    {
      sheet: 'settings-routines',
      icon: Clock,
      title: 'Утренние сборы',
      subtitle: prepSummary,
      value: `${totalPrepMin} мин`,
    },
    {
      sheet: 'settings-stops',
      icon: MapPin,
      title: 'Мои остановки',
      subtitle: 'В колледж и обратно домой',
      value: `${snapshot.stops.length} ост.`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Clean Telegram-native Profile Header */}
      <header className="flex items-center gap-3.5 px-0.5">
        <div className="w-12 h-12 rounded-full overflow-hidden border border-white/[0.14] bg-[#1C1D22] flex items-center justify-center text-[15px] font-semibold text-white shrink-0">
          {userDisplay.photoUrl ? (
            <img src={userDisplay.photoUrl} alt="Аватар" className="w-full h-full object-cover" />
          ) : (
            userDisplay.initials
          )}
        </div>
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-white truncate">
            {userDisplay.firstName}
          </h1>
          <p className="text-[13px] text-[#8E8E93] truncate">
            Дом → {snapshot.user.collegeName}
          </p>
        </div>
      </header>

      {/* Group 1: My Commute Setup */}
      <section className="space-y-2">
        <h2 className="text-[12px] font-medium text-[#8E8E93] px-1">Мой маршрут</h2>
        <div className="rounded-[24px] bg-[#121214] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
          {routeRows.map(({ sheet, icon: Icon, title, subtitle, value }) => (
            <button
              key={title}
              type="button"
              onClick={() => {
                haptics.light();
                openSheet(sheet);
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#19191D] active:bg-[#1E1E23] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-white/[0.06] flex items-center justify-center text-white shrink-0">
                  <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-white truncate">{title}</p>
                  <p className="text-[12px] text-[#8E8E93] truncate">{subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[12px] font-semibold tabular-nums text-[#F5A623]">
                  {value}
                </span>
                <ChevronRight className="w-4 h-4 text-[#5E5E64]" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Group 2: Notifications */}
      <section className="space-y-2">
        <h2 className="text-[12px] font-medium text-[#8E8E93] px-1">Уведомления</h2>
        <div className="rounded-[24px] bg-[#121214] border border-white/[0.06] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              haptics.light();
              openSheet('settings-notifications');
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#19191D] active:bg-[#1E1E23] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-white/[0.06] flex items-center justify-center text-white shrink-0">
                <Bell className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-white truncate">
                  Напоминания в Telegram
                </p>
                <p className="text-[12px] text-[#8E8E93] truncate">
                  Будильник вечером · выход за {snapshot.user.morningLeadMin}м
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[12px] font-semibold tabular-nums text-[#F5A623]">
                {snapshot.user.eveningCheckinTime}
              </span>
              <ChevronRight className="w-4 h-4 text-[#5E5E64]" />
            </div>
          </button>
        </div>
      </section>

      {/* Discreet developer diagnostics entry + brand signature */}
      <footer className="pt-2 pb-1 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => {
            haptics.light();
            openSheet('settings-providers');
          }}
          className="inline-flex items-center gap-1.5 py-1.5 px-3 text-[12px] text-[#8E8E93] hover:text-white transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Диагностика и тест-режим
        </button>

        <div className="flex items-center justify-center gap-2 text-[12px] text-[#82828A]">
          <HeadwayLogo variant="mark" size={16} />
          <span>Headway · Бишкек</span>
        </div>
      </footer>

      <SettingsSheets snapshot={snapshot} />
    </div>
  );
}
