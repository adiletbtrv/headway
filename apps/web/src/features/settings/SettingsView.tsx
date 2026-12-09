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
      title: 'Уведомления и авто-будильник',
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

      {/* Compact live provider health badges */}
      <section className="rounded-[24px] bg-[#121214] border border-white/[0.06] p-4">
        <p className="text-[11px] uppercase tracking-[0.08em] text-[#8E8E93] mb-2.5">
          Статус источников
        </p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { name: 'Погода', src: snapshot.providerHealth.weather.source },
            { name: 'Автобусы', src: snapshot.providerHealth.transport.source },
            { name: 'Пробки', src: snapshot.providerHealth.traffic.source },
          ].map((item) => (
            <div
              key={item.name}
              className="rounded-xl bg-black/45 border border-white/[0.05] p-2.5 text-center"
            >
              <p className="text-[11px] text-[#8E8E93]">{item.name}</p>
              <p
                className={`text-[11px] font-bold uppercase mt-1 ${
                  item.src === 'live'
                    ? 'text-[#32D74B]'
                    : item.src === 'cache'
                      ? 'text-white'
                      : 'text-[#F5A623]'
                }`}
              >
                {item.src}
              </p>
            </div>
          ))}
        </div>
      </section>

      <SettingsSheets snapshot={snapshot} />
    </div>
  );
}
