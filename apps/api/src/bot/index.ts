import {
  CrowdingLevelSchema,
  addMinutes,
  getBishkekDayOfWeek,
  getTimeBucket30,
  type CommuteSnapshotResponse,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import { Bot, InlineKeyboard } from 'grammy';
import type { Update } from 'grammy/types';
import type { Env } from '../config/env.js';
import type { CommuteOrchestrator } from '../services/commute-orchestrator.js';
import { ensureUserWithDefaults } from '../services/user-service.js';

const EDIT_THROTTLE_MS = 30_000;

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function formatCrowdingLabel(level: 'FREE' | 'MODERATE' | 'PACKED'): string {
  switch (level) {
    case 'FREE':
      return 'свободно';
    case 'MODERATE':
      return 'средне';
    case 'PACKED':
      return 'тесно';
  }
}

export class HeadwayBot {
  private bot: Bot | null = null;
  private initialized = false;
  private running = false;
  private readonly lastLiveTextByChat = new Map<string, { text: string; updatedAt: number }>();

  constructor(
    private readonly env: Env,
    private readonly db: PrismaClient,
    private readonly orchestrator: CommuteOrchestrator
  ) {}

  private ensureBotInstance(): Bot | null {
    if (!this.env.TELEGRAM_BOT_TOKEN.trim()) return null;
    if (!this.bot) {
      this.bot = new Bot(this.env.TELEGRAM_BOT_TOKEN);
      this.registerHandlers(this.bot);
    }
    return this.bot;
  }

  private buildLaunchKeyboard(includeQuickActions = true): InlineKeyboard {
    const kb = new InlineKeyboard();
    if (this.env.TELEGRAM_WEBAPP_URL.startsWith('https://')) {
      kb.webApp('Открыть Headway', this.env.TELEGRAM_WEBAPP_URL).row();
    }
    if (includeQuickActions) {
      kb.text('Когда выходить', 'nav:morning')
        .text('Будильник', 'nav:checkin')
        .row()
        .text('Когда домой', 'nav:home');
    }
    return kb;
  }

  private renderCheckinView(snapshot: CommuteSnapshotResponse): {
    text: string;
    keyboard: InlineKeyboard;
  } {
    const plan = snapshot.wakeUpPlan;
    const temp = snapshot.weather.tempC > 0 ? `+${snapshot.weather.tempC}` : `${snapshot.weather.tempC}`;
    const lines = ['<b>Будильник на завтра</b>', ''];

    if (plan) {
      lines.push(`Подъём: <b>${plan.alarmTime}</b>`);
      lines.push(`Выход из дома: <b>${plan.plannedLeaveTime}</b> · пара в ${plan.targetClassTime}`);
    } else {
      lines.push('Завтра выходной — будильник не нужен.');
    }

    lines.push(
      `Погода: ${temp}°C, ${esc(snapshot.weather.descriptionRu.toLowerCase())} · пробки ${snapshot.traffic.index}/10`
    );
    lines.push('');
    lines.push('<i>Отметь, что сделаешь утром — время пересчитается сразу:</i>');

    const kb = new InlineKeyboard();
    snapshot.routineModules.forEach((mod, idx) => {
      const mark = mod.isEnabled ? '✓' : '○';
      const suffix = mod.durationMin > 0 ? ` +${mod.durationMin}м` : '';
      kb.text(`${mark} ${mod.title}${suffix}`, `rt:${mod.id}`);
      if (idx % 2 === 1) kb.row();
    });
    if (snapshot.routineModules.length % 2 === 1) kb.row();

    if (plan) {
      kb.text(
        snapshot.alarmLocked ? `✓ Будильник на ${plan.alarmTime}` : `Подтвердить ${plan.alarmTime}`,
        'alarm:lock'
      ).row();
    }
    if (this.env.TELEGRAM_WEBAPP_URL.startsWith('https://')) {
      kb.webApp('Открыть в Headway', this.env.TELEGRAM_WEBAPP_URL);
    }

    return { text: lines.join('\n'), keyboard: kb };
  }

  private renderMorningView(snapshot: CommuteSnapshotResponse): {
    text: string;
    keyboard: InlineKeyboard;
  } {
    const best = snapshot.bestOption;
    const lines = ['<b>Выезд сейчас</b>', ''];

    if (best) {
      const leaveLine =
        best.liveLeaveInMin <= 0
          ? '<b>Пора выходить из дома</b>'
          : `Выходи через <b>${Math.ceil(best.liveLeaveInMin)} мин</b>`;
      lines.push(leaveLine);
      lines.push(`Остановка: <b>${esc(best.stopName)}</b> (${best.adjustedWalkMin} мин пешком)`);
      lines.push(
        `Автобус: <b>№${esc(best.routeNumber)}</b> через ${Math.round(best.etaMinutes)} мин · ${formatCrowdingLabel(best.crowdingLevel)}`
      );
      lines.push(
        `Прибытие: ~<b>${best.predictedArrivalTime}</b>${best.isLate ? ` (опоздание ${best.lateByMin} мин)` : ''}`
      );
    } else {
      lines.push('Сейчас рядом нет подходящих рейсов. Открой карту, чтобы посмотреть автобусы на линии.');
    }

    if (snapshot.delayOffsetMin > 0) {
      lines.push(`<i>Учтён сдвиг +${snapshot.delayOffsetMin} мин</i>`);
    }

    const kb = new InlineKeyboard()
      .text('+5 мин', 'delay:5')
      .text('+10 мин', 'delay:10')
      .text('+15 мин', 'delay:15')
      .row()
      .text('Я вышел', 'trip:start')
      .text('Обновить', 'live:refresh');

    if (this.env.TELEGRAM_WEBAPP_URL.startsWith('https://')) {
      kb.row().webApp('Открыть на карте', this.env.TELEGRAM_WEBAPP_URL);
    }

    return { text: lines.join('\n'), keyboard: kb };
  }

  private renderHomeView(snapshot: CommuteSnapshotResponse): {
    text: string;
    keyboard: InlineKeyboard;
  } {
    const opt = snapshot.departureOptimizer;
    const lines = [
      '<b>Дорога домой</b>',
      '',
      `Лучше выехать в <b>${opt.recommendedDepartureTime}</b> (дома ~${opt.recommendedArrivalTime})`,
      opt.minutesSaved > 0
        ? `Экономия в пробках: <b>${opt.minutesSaved} мин</b>`
        : 'Дорога сейчас свободная — можно ехать сразу.',
      '',
      `<i>${esc(opt.verdictText)}</i>`,
    ];

    const kb = new InlineKeyboard();
    if (opt.recommendedOffsetMin > 0) {
      kb.text(`Напомнить в ${opt.recommendedDepartureTime}`, `rem:exit:${opt.recommendedOffsetMin}`).row();
    }
    if (snapshot.bestOption) {
      const { routeNumber, stopId } = snapshot.bestOption;
      kb.text('Свободно', `fb:FREE:${routeNumber}:${stopId}`)
        .text('Средне', `fb:MODERATE:${routeNumber}:${stopId}`)
        .text('Тесно', `fb:PACKED:${routeNumber}:${stopId}`);
    }
    if (this.env.TELEGRAM_WEBAPP_URL.startsWith('https://')) {
      kb.row().webApp('Карта и график пробок', this.env.TELEGRAM_WEBAPP_URL);
    }

    return { text: lines.join('\n'), keyboard: kb };
  }

  private registerHandlers(bot: Bot): void {
    bot.catch((err) => {
      console.error('grammY handler error:', err.error);
    });

    bot.command('start', async (ctx) => {
      if (!ctx.from) return;
      await ensureUserWithDefaults(
        this.db,
        String(ctx.from.id),
        ctx.from.first_name,
        ctx.chat ? String(ctx.chat.id) : undefined
      );
      const snapshot = await this.orchestrator.getSnapshot(String(ctx.from.id), ctx.from.first_name);
      const summaryLine =
        snapshot.bestOption && snapshot.phase === 'MORNING_COUNTDOWN'
          ? `Сейчас: выходи через <b>${Math.max(0, Math.ceil(snapshot.bestOption.liveLeaveInMin))} мин</b> на №${esc(snapshot.bestOption.routeNumber)} от «${esc(snapshot.bestOption.stopName)}».`
          : snapshot.wakeUpPlan
            ? `Ближайший будильник: <b>${snapshot.wakeUpPlan.alarmTime}</b> (выход в ${snapshot.wakeUpPlan.plannedLeaveTime}, пара в ${snapshot.wakeUpPlan.targetClassTime}).`
            : 'Сегодня пар нет — можно спокойно отдыхать.';

      await ctx.reply(
        `<b>Headway</b> · маршрут до ${esc(snapshot.user.collegeName)}\n\n${summaryLine}\n\nОткрой мини-приложение, чтобы видеть автобусы на карте в реальном времени и настроить свой маршрут:`,
        { parse_mode: 'HTML', reply_markup: this.buildLaunchKeyboard(true) }
      );
    });

    bot.command('help', async (ctx) => {
      await ctx.reply(
        [
          '<b>Как пользоваться Headway</b>',
          '',
          '• <b>Сегодня</b> — сразу показывает, во сколько вставать или через сколько выходить.',
          '• <b>Карта</b> — живые автобусы Бишкека, твои остановки, дом и колледж.',
          '• <b>Дорога</b> — подскажет, когда выгоднее ехать домой без пробок.',
          '• <b>Профиль</b> — здесь задаются адреса, расписание пар, утренние сборы и уведомления.',
          '',
          'Команды: /now · /tomorrow · /home · /settings',
        ].join('\n'),
        { parse_mode: 'HTML', reply_markup: this.buildLaunchKeyboard(false) }
      );
    });

    const handleTomorrow = async (ctx: {
      from?: { id: number; first_name: string };
      chat?: { id: number };
      reply: (text: string, opts?: { parse_mode?: 'HTML'; reply_markup?: InlineKeyboard }) => Promise<unknown>;
    }) => {
      if (!ctx.from) return;
      await ensureUserWithDefaults(
        this.db,
        String(ctx.from.id),
        ctx.from.first_name,
        ctx.chat ? String(ctx.chat.id) : undefined
      );
      const snapshot = await this.orchestrator.getSnapshot(String(ctx.from.id), ctx.from.first_name);
      const view = this.renderCheckinView(snapshot);
      await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
    };

    const handleNow = async (ctx: {
      from?: { id: number; first_name: string };
      chat?: { id: number };
      reply: (text: string, opts?: { parse_mode?: 'HTML'; reply_markup?: InlineKeyboard }) => Promise<unknown>;
    }) => {
      if (!ctx.from) return;
      await ensureUserWithDefaults(
        this.db,
        String(ctx.from.id),
        ctx.from.first_name,
        ctx.chat ? String(ctx.chat.id) : undefined
      );
      const snapshot = await this.orchestrator.getSnapshot(String(ctx.from.id), ctx.from.first_name);
      const view = this.renderMorningView(snapshot);
      await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
    };

    bot.command('checkin', handleTomorrow);
    bot.command('tomorrow', handleTomorrow);
    bot.command('morning', handleNow);
    bot.command('now', handleNow);

    bot.command('home', async (ctx) => {
      if (!ctx.from) return;
      await ensureUserWithDefaults(
        this.db,
        String(ctx.from.id),
        ctx.from.first_name,
        ctx.chat ? String(ctx.chat.id) : undefined
      );
      const snapshot = await this.orchestrator.getSnapshot(String(ctx.from.id), ctx.from.first_name, {
        direction: 'TO_HOME',
      });
      const view = this.renderHomeView(snapshot);
      await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
    });

    bot.command('settings', async (ctx) => {
      if (!ctx.from) return;
      await ensureUserWithDefaults(
        this.db,
        String(ctx.from.id),
        ctx.from.first_name,
        ctx.chat ? String(ctx.chat.id) : undefined
      );
      await ctx.reply(
        '<b>Настройки маршрута</b>\n\nАдреса дома и колледжа, расписание пар, остановки и уведомления настраиваются во вкладке <b>Профиль</b>:',
        { parse_mode: 'HTML', reply_markup: this.buildLaunchKeyboard(false) }
      );
    });

    bot.on('callback_query:data', async (ctx) => {
      if (!ctx.from) return;
      const data = ctx.callbackQuery.data;
      const tgId = String(ctx.from.id);
      const firstName = ctx.from.first_name;
      const chatId = ctx.chat ? String(ctx.chat.id) : undefined;
      const hydrated = await ensureUserWithDefaults(this.db, tgId, firstName, chatId);

      if (data === 'nav:checkin') {
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName, { hydrated });
        const view = this.renderCheckinView(snapshot);
        await ctx.answerCallbackQuery();
        await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
        return;
      }

      if (data === 'nav:morning' || data === 'live:refresh') {
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName, { hydrated });
        const view = this.renderMorningView(snapshot);
        await ctx.answerCallbackQuery(data === 'live:refresh' ? 'Обновлено' : undefined);
        if (data === 'live:refresh' && chatId) {
          await this.safeEditMessage(ctx, chatId, view.text, view.keyboard, false);
        } else {
          await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
        }
        return;
      }

      if (data === 'nav:home') {
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName, {
          direction: 'TO_HOME',
          hydrated,
        });
        const view = this.renderHomeView(snapshot);
        await ctx.answerCallbackQuery();
        await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
        return;
      }

      if (data.startsWith('rt:')) {
        const moduleId = data.slice(3);
        const target = hydrated.routines.find((r) => r.id === moduleId);
        if (target) {
          await this.db.routineModule.update({
            where: { id: target.id },
            data: { isEnabled: !target.isEnabled },
          });
        }
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName);
        const view = this.renderCheckinView(snapshot);
        await ctx.answerCallbackQuery('Пересчитано');
        if (chatId) {
          await this.safeEditMessage(ctx, chatId, view.text, view.keyboard, false);
        }
        return;
      }

      if (data === 'alarm:lock') {
        const nextLocked = !hydrated.profile.alarmLocked;
        await this.db.userProfile.update({
          where: { id: hydrated.profile.id },
          data: { alarmLocked: nextLocked },
        });
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName);
        const view = this.renderCheckinView(snapshot);
        await ctx.answerCallbackQuery(nextLocked ? 'Будильник подтверждён' : 'Снято');
        if (chatId) {
          await this.safeEditMessage(ctx, chatId, view.text, view.keyboard, false);
        }
        if (nextLocked && snapshot.wakeUpPlan) {
          const tagLine = snapshot.user.autoAlarmTagEnabled
            ? `\n<code>ALARM:${snapshot.wakeUpPlan.alarmTime}</code>`
            : '';
          await ctx.reply(
            `Будильник на <b>${snapshot.wakeUpPlan.alarmTime}</b> сохранён. Выход из дома в ${snapshot.wakeUpPlan.plannedLeaveTime}.${tagLine}`,
            { parse_mode: 'HTML' }
          );
        }
        return;
      }

      if (data.startsWith('delay:')) {
        const delta = Number(data.slice(6));
        if (Number.isFinite(delta) && delta >= 0 && delta <= 60) {
          await this.db.userProfile.update({
            where: { id: hydrated.profile.id },
            data: { delayOffsetMin: delta },
          });
        }
        const snapshot = await this.orchestrator.getSnapshot(tgId, firstName);
        const view = this.renderMorningView(snapshot);
        await ctx.answerCallbackQuery(`Сдвиг +${delta} мин`);
        if (chatId) {
          await this.safeEditMessage(ctx, chatId, view.text, view.keyboard, false);
        }
        return;
      }

      if (data === 'trip:start') {
        await this.db.userProfile.update({
          where: { id: hydrated.profile.id },
          data: { tripStartedAt: new Date() },
        });
        await ctx.answerCallbackQuery('Хорошей дороги');
        await ctx.reply(
          'Ты в пути. Когда доедешь, отметь в приложении, насколько свободно было в салоне — так прогноз станет точнее.'
        );
        return;
      }

      if (data.startsWith('rem:exit:')) {
        const offsetMin = Number(data.slice(9));
        if (Number.isFinite(offsetMin) && offsetMin > 0 && offsetMin <= 180) {
          const remindAt = addMinutes(new Date(), Math.max(1, offsetMin - 10));
          await this.db.scheduledReminder.create({
            data: {
              userId: hydrated.profile.id,
              kind: 'EXIT_SLOT',
              status: 'PENDING',
              scheduledFor: remindAt,
              message: 'Пора собираться домой — оптимальное время выезда через 10 мин.',
            },
          });
          await ctx.answerCallbackQuery('Напоминание поставлено');
        } else {
          await ctx.answerCallbackQuery('Некорректный интервал');
        }
        return;
      }

      if (data.startsWith('fb:')) {
        const [, rawLevel, routeNumber, stopId] = data.split(':');
        const level = CrowdingLevelSchema.safeParse(rawLevel);
        if (level.success && routeNumber && stopId) {
          const ownsStop = hydrated.stops.some((s) => s.id === stopId);
          if (!ownsStop) {
            await ctx.answerCallbackQuery('Остановка не найдена');
            return;
          }
          const now = new Date();
          await this.db.commuteFeedback.create({
            data: {
              userId: hydrated.profile.id,
              routeNumber,
              stopId,
              dayOfWeek: getBishkekDayOfWeek(now),
              timeBucket30: getTimeBucket30(now),
              crowdingLevel: level.data,
              recordedAt: now,
            },
          });
          await ctx.answerCallbackQuery('Спасибо, учту на будущее');
        } else {
          await ctx.answerCallbackQuery();
        }
      }
    });
  }

  private async safeEditMessage(
    ctx: {
      editMessageText: (
        text: string,
        opts?: { parse_mode?: 'HTML'; reply_markup?: InlineKeyboard }
      ) => Promise<unknown>;
    },
    chatId: string,
    text: string,
    keyboard: InlineKeyboard,
    enforceThrottle: boolean
  ): Promise<void> {
    const prev = this.lastLiveTextByChat.get(chatId);
    const now = Date.now();
    if (prev && prev.text === text) return;
    if (enforceThrottle && prev && now - prev.updatedAt < EDIT_THROTTLE_MS) return;

    try {
      await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: keyboard });
      this.lastLiveTextByChat.set(chatId, { text, updatedAt: now });
    } catch {
      // Ignore Telegram "message is not modified" or stale callback message errors.
    }
  }

  async handleWebhookUpdate(update: Update): Promise<void> {
    const bot = this.ensureBotInstance();
    if (!bot) return;
    if (!this.initialized) {
      await bot.init();
      this.initialized = true;
    }
    await bot.handleUpdate(update);
  }

  async start(): Promise<void> {
    const bot = this.ensureBotInstance();
    if (!bot) {
      console.log('TELEGRAM_BOT_TOKEN is empty; skipping grammY polling (HTTP API active).');
      return;
    }

    this.running = true;
    void bot.start({
      onStart: (info) => {
        console.log(`grammY bot started as @${info.username}`);
      },
    });
  }

  async stop(): Promise<void> {
    if (this.bot && this.running) {
      this.running = false;
      await this.bot.stop();
    }
  }

  async sendMessage(chatId: string, text: string, keyboard?: InlineKeyboard): Promise<number | null> {
    const bot = this.ensureBotInstance();
    if (!bot) return null;
    try {
      const sent = await bot.api.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        ...(keyboard ? { reply_markup: keyboard } : {}),
      });
      return sent.message_id;
    } catch (err) {
      console.error(`Failed to send Telegram message to ${chatId}:`, err);
      return null;
    }
  }

  async sendAlarmConfirmation(
    telegramUserId: string,
    alarmTime: string,
    includeTag: boolean
  ): Promise<void> {
    const profile = await this.db.userProfile.findUnique({ where: { telegramUserId } });
    const chatId = profile?.chatId ?? telegramUserId;
    const tagLine = includeTag ? `\n<code>ALARM:${alarmTime}</code>` : '';
    await this.sendMessage(chatId, `Будильник Headway на <b>${alarmTime}</b> подтверждён.${tagLine}`);
  }

  async sendEveningCheckinToUser(
    telegramUserId: string,
    firstName: string,
    chatId: string
  ): Promise<void> {
    const snapshot = await this.orchestrator.getSnapshot(telegramUserId, firstName);
    const view = this.renderCheckinView(snapshot);
    await this.sendMessage(chatId, view.text, view.keyboard);
  }

  async sendHomeDepartureToUser(
    telegramUserId: string,
    firstName: string,
    chatId: string
  ): Promise<void> {
    const snapshot = await this.orchestrator.getSnapshot(telegramUserId, firstName, {
      direction: 'TO_HOME',
    });
    const view = this.renderHomeView(snapshot);
    await this.sendMessage(chatId, view.text, view.keyboard);
  }
}
