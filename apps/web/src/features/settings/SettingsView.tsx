import type { CommuteSnapshotResponse } from '@headway/engine';
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Layers,
  MapPin,
  Radio,
} from 'lucide-react';
import { phaseLabel, scenarioLabel } from '../../lib/format';
import { getTelegramUserDisplay, haptics } from '../../lib/telegram';
import { HeadwayLogo } from '../../components/ui/HeadwayLogo';
import { useUiStore, type ActiveSheet } from '../../store/ui-store';
import { SettingsSheets } from './SettingsSheets';

interface SettingsViewProps {
  snapshot: CommuteSnapshotResponse;
}

export function SettingsView({ snapshot }: SettingsViewProps) {
  const openSheet = useUiStore((s) => s.openSheet);
  const userDisplay = getTelegramUserDisplay(snapshot.user.firstName);

  const activeDaysCount = snapshot.schedule.filter((d) => d.isClassDay).length;
  const enabledModulesCount = snapshot.routineModules.filter((m) => m.isEnabled).length;

  const rows: {
    sheet: ActiveSheet;
    icon: typeof CalendarDays;
    title: string;
    subtitle: string;
    value: string;
  }[] = [
    {
      sheet: 'settings-schedule',
      icon: CalendarDays,
      title: 'Расписание пар',
      subtitle: 'Учебные дни, начало и конец пар',
      value: `${activeDaysCount} дн/нед`,
    },
    {
      sheet: 'settings-routines',
      icon: Layers,
      title: 'Модули сборов',
      subtitle: `База ${snapshot.user.basePrepMin}м · выбрано ${enabledModulesCount}`,
      value: `${snapshot.wakeUpPlan?.prepTotalMin ?? snapshot.user.basePrepMin}м`,
    },
    {
      sheet: 'settings-stops',
      icon: MapPin,
      title: 'Остановки и маршруты',
      subtitle: 'Точки посадки для колледжа и дома',
      value: `${snapshot.stops.length} ост.`,
    },
    {
      sheet: 'settings-providers',
      icon: Radio,
      title: 'Провайдеры и симулятор',
      subtitle: `${scenarioLabel(snapshot.user.simulatorScenario)} · ${phaseLabel(snapshot.user.phaseOverride)}`,
      value: snapshot.user.providerMode,
    },
    {
      sheet: 'settings-notifications',
      icon: Bell,
      title: 'Уведомления и будильник',
      subtitle: snapshot.user.autoAlarmTagEnabled ? 'Тег ALARM:HH:MM включён' : 'Чек-ин в Telegram',
      value: snapshot.user.eveningCheckinTime,
    },
  ];

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3.5 px-1">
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
          <p className="text-[12px] text-[#8E8E93]">
            Бишкек · {snapshot.user.collegeName}
          </p>
        </div>
      </header>

      <section className="rounded-[24px] bg-[#121214] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
        {rows.map(({ sheet, icon: Icon, title, subtitle, value }) => (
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
      </section>

      {/* Compact live provider health cards with telemetry details */}
      <section className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#8E8E93]">
            Источники данных
          </p>
          <span className="text-[11px] text-[#8E8E93] tabular-nums">
            {snapshot.bishkekTime} Бишкек
          </span>
        </div>
        <div className="space-y-2">
          {[
            {
              name: 'Менин Шаарым / GPS',
              status: snapshot.providerHealth.transport,
            },
            {
              name: '2GIS Пробки',
              status: snapshot.providerHealth.traffic,
            },
            {
              name: 'Open-Meteo',
              status: snapshot.providerHealth.weather,
            },
          ].map(({ name, status }) => (
            <div
              key={name}
              className="rounded-xl bg-black/45 border border-white/[0.05] px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-white truncate">{name}</p>
                <p className="text-[11px] text-[#8E8E93] truncate">
                  {status.detail ?? status.source}
                  {typeof status.latencyMs === 'number' && status.latencyMs > 0
                    ? ` · ${status.latencyMs}мс`
                    : ''}
                </p>
              </div>
              <span
                className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  status.source === 'live'
                    ? 'bg-[#32D74B]/15 text-[#32D74B]'
                    : status.source === 'cache'
                      ? 'bg-white/[0.12] text-white'
                      : 'bg-[#F5A623]/15 text-[#F5A623]'
                }`}
              >
                {status.source === 'cache' ? 'LIVE' : status.source}
              </span>
            </div>
          ))}
        </div>
      </section>

      <footer className="pt-2 pb-1 flex items-center justify-center gap-2 text-[12px] text-[#5E5E64]">
        <HeadwayLogo variant="mark" size={16} />
        <span>Headway · Бишкек</span>
      </footer>

      <SettingsSheets snapshot={snapshot} />
    </div>
  );
}
