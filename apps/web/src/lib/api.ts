import type {
  CommuteSnapshotResponse,
  CrowdingLevel,
  DayPhase,
  Direction,
  ProviderMode,
  SimulatorScenario,
  TransportCatalogResponse,
} from '@headway/engine';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUiStore } from '../store/ui-store';
import { getTelegramInitData } from './telegram';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

// Monotonic sequence counter prevents slower earlier mutation responses from overwriting newer rapid edits.
let mutationSeq = 0;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const initData = getTelegramInitData();
  if (initData) {
    headers['X-Telegram-Init-Data'] = initData;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiError(res.status, `API ${res.status}: ${errText || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export function useAppMeta() {
  return useQuery({
    queryKey: ['app-meta'],
    queryFn: () =>
      apiFetch<{ app: string; botUsername: string | null; authRequired: boolean }>('/v1/meta'),
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

export function useTransportCatalog(enabled = true) {
  return useQuery({
    queryKey: ['transport-catalog'],
    queryFn: () => apiFetch<TransportCatalogResponse>('/v1/transport/catalog'),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function snapshotQueryKey(direction?: Direction, targetArrival?: string | null) {
  return ['commute-snapshot', direction ?? 'auto', targetArrival ?? 'none'] as const;
}

export function useCommuteSnapshot(
  direction?: Direction,
  targetArrival?: string | null,
  pollingPaused = false
) {
  return useQuery({
    queryKey: snapshotQueryKey(direction, targetArrival),
    queryFn: () => {
      const qs = new URLSearchParams();
      if (direction) qs.set('direction', direction);
      if (targetArrival) qs.set('targetArrival', targetArrival);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return apiFetch<CommuteSnapshotResponse>(`/v1/commute/snapshot${suffix}`);
    },
    refetchInterval: pollingPaused ? false : 30_000,
    refetchIntervalInBackground: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
    staleTime: 12_000,
    retry: (failureCount, err) => {
      if (err instanceof ApiError && err.status === 401) return false;
      return failureCount < 1;
    },
  });
}

interface OptimisticCtx {
  seq: number;
  previous: [readonly unknown[], CommuteSnapshotResponse | undefined][];
}

function useOptimisticSnapshotMutation<TVariables, TResponse = CommuteSnapshotResponse>(config: {
  mutationFn: (vars: TVariables) => Promise<TResponse>;
  optimisticUpdate?: (prev: CommuteSnapshotResponse, vars: TVariables) => CommuteSnapshotResponse;
  extractSnapshot?: (res: TResponse) => CommuteSnapshotResponse;
}) {
  const queryClient = useQueryClient();

  return useMutation<TResponse, Error, TVariables, OptimisticCtx>({
    mutationFn: config.mutationFn,
    onMutate: async (vars) => {
      const seq = ++mutationSeq;
      await queryClient.cancelQueries({ queryKey: ['commute-snapshot'] });
      const previous = queryClient.getQueriesData<CommuteSnapshotResponse>({
        queryKey: ['commute-snapshot'],
      });
      if (config.optimisticUpdate) {
        queryClient.setQueriesData<CommuteSnapshotResponse>(
          { queryKey: ['commute-snapshot'] },
          (prev) => (prev ? config.optimisticUpdate!(prev, vars) : prev)
        );
      }
      return { seq, previous };
    },
    onSuccess: (res, _vars, ctx) => {
      // Ignore stale responses if the user already fired a newer rapid edit.
      if (ctx && ctx.seq !== mutationSeq) return;
      const updated = config.extractSnapshot
        ? config.extractSnapshot(res)
        : (res as unknown as CommuteSnapshotResponse);
      if (!updated) return;
      queryClient.setQueriesData<CommuteSnapshotResponse>(
        { queryKey: ['commute-snapshot'] },
        (prev) => {
          const override = useUiStore.getState().directionOverride;
          return prev && override ? { ...updated, direction: override } : updated;
        }
      );
    },
    onError: (_err, _vars, ctx) => {
      if (ctx && ctx.seq === mutationSeq) {
        for (const [key, data] of ctx.previous) {
          queryClient.setQueryData(key, data);
        }
        useUiStore.getState().showToast('Не удалось сохранить — проверьте связь');
      }
    },
  });
}

export function useToggleRoutine() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: { moduleId: string; isEnabled: boolean }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/routine/toggle', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, { moduleId, isEnabled }) => {
      const target = prev.routineModules.find((m) => m.id === moduleId);
      const nextModules = prev.routineModules.map((m) => {
        if (target?.key === 'quick' && isEnabled) {
          return m.id === moduleId ? { ...m, isEnabled: true } : { ...m, isEnabled: false };
        }
        if (m.id === moduleId) return { ...m, isEnabled };
        if (isEnabled && m.key === 'quick') return { ...m, isEnabled: false };
        return m;
      });
      return { ...prev, routineModules: nextModules };
    },
  });
}

export function useLockAlarm() {
  return useOptimisticSnapshotMutation({
    mutationFn: () =>
      apiFetch<{
        alarmLocked: boolean;
        alarmTime: string | null;
        automationTag: string | null;
        snapshot: CommuteSnapshotResponse;
      }>('/v1/alarm/lock', { method: 'POST' }),
    optimisticUpdate: (prev) => ({ ...prev, alarmLocked: !prev.alarmLocked }),
    extractSnapshot: (res) => res.snapshot,
  });
}

export function useShiftDelay() {
  return useOptimisticSnapshotMutation({
    mutationFn: (delayOffsetMin: number) =>
      apiFetch<CommuteSnapshotResponse>('/v1/delay', {
        method: 'POST',
        body: JSON.stringify({ delayOffsetMin }),
      }),
    optimisticUpdate: (prev, delayOffsetMin) => ({ ...prev, delayOffsetMin }),
  });
}

export function useTripAction() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: { action: 'START' | 'SKIP_BUS' | 'ARRIVE' | 'RESET'; vehicleKey?: string }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/trip/action', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, payload) => {
      if (payload.action === 'START') {
        return { ...prev, phase: 'ON_THE_WAY', tripStartedAt: new Date().toISOString() };
      }
      if (payload.action === 'ARRIVE' || payload.action === 'RESET') {
        return { ...prev, tripStartedAt: null, delayOffsetMin: 0 };
      }
      return prev;
    },
  });
}

export function useSubmitFeedback() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: { routeNumber: string; stopId: string; crowdingLevel: CrowdingLevel }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/feedback', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

export function useCreateReminder() {
  return useMutation({
    mutationFn: (payload: {
      kind: 'ALARM_LOCK' | 'EXIT_SLOT' | 'MORNING_LEAVE';
      scheduledFor: string;
      message: string;
    }) =>
      apiFetch<{ id: string; scheduledFor: string }>('/v1/reminders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

export interface GeocodePlace {
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}

export function useGeocodeSearch(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ['geocode', trimmed],
    queryFn: () =>
      apiFetch<{ results: GeocodePlace[] }>(`/v1/geocode?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
    staleTime: 10 * 60_000,
  });
}

export function useUpdateSettings() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: {
      basePrepMin?: number;
      safetyMarginMin?: number;
      eveningCheckinTime?: string;
      morningLeadMin?: number;
      autoAlarmTagEnabled?: boolean;
      providerMode?: ProviderMode;
      simulatorScenario?: SimulatorScenario;
      phaseOverride?: DayPhase | null;
      alarmLocked?: boolean;
      collegeName?: string;
      collegeLat?: number;
      collegeLng?: number;
      homeLat?: number;
      homeLng?: number;
    }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, patch) => ({
      ...prev,
      ...(patch.alarmLocked !== undefined ? { alarmLocked: patch.alarmLocked } : {}),
      ...(patch.phaseOverride !== undefined && patch.phaseOverride !== null
        ? { phase: patch.phaseOverride }
        : {}),
      user: {
        ...prev.user,
        ...(patch.basePrepMin !== undefined ? { basePrepMin: patch.basePrepMin } : {}),
        ...(patch.safetyMarginMin !== undefined ? { safetyMarginMin: patch.safetyMarginMin } : {}),
        ...(patch.eveningCheckinTime !== undefined
          ? { eveningCheckinTime: patch.eveningCheckinTime }
          : {}),
        ...(patch.morningLeadMin !== undefined ? { morningLeadMin: patch.morningLeadMin } : {}),
        ...(patch.autoAlarmTagEnabled !== undefined
          ? { autoAlarmTagEnabled: patch.autoAlarmTagEnabled }
          : {}),
        ...(patch.providerMode !== undefined ? { providerMode: patch.providerMode } : {}),
        ...(patch.simulatorScenario !== undefined
          ? { simulatorScenario: patch.simulatorScenario }
          : {}),
        ...(patch.phaseOverride !== undefined ? { phaseOverride: patch.phaseOverride } : {}),
        ...(patch.collegeName !== undefined ? { collegeName: patch.collegeName } : {}),
        ...(patch.collegeLat !== undefined ? { collegeLat: patch.collegeLat } : {}),
        ...(patch.collegeLng !== undefined ? { collegeLng: patch.collegeLng } : {}),
        ...(patch.homeLat !== undefined ? { homeLat: patch.homeLat } : {}),
        ...(patch.homeLng !== undefined ? { homeLng: patch.homeLng } : {}),
      },
    }),
  });
}

export function useUpsertSchedule() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: {
      dayOfWeek: number;
      isClassDay: boolean;
      firstClassTime: string;
      lastClassTime: string;
      campusWalkMin: number;
      arriveEarlyMarginMin: number;
    }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings/schedule', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, payload) => {
      const existing = prev.schedule.find((d) => d.dayOfWeek === payload.dayOfWeek);
      const nextDay = {
        id: existing?.id ?? `opt-day-${payload.dayOfWeek}`,
        ...payload,
      };
      const nextSchedule = [
        ...prev.schedule.filter((d) => d.dayOfWeek !== payload.dayOfWeek),
        nextDay,
      ].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
      return {
        ...prev,
        schedule: nextSchedule,
        activeSchedule:
          prev.activeSchedule?.dayOfWeek === payload.dayOfWeek ? nextDay : prev.activeSchedule,
        tomorrowSchedule:
          prev.tomorrowSchedule?.dayOfWeek === payload.dayOfWeek ? nextDay : prev.tomorrowSchedule,
      };
    },
  });
}

export function useCreateRoutineModule() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: { title: string; durationMin: number; isEnabled?: boolean }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings/routines', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, payload) => ({
      ...prev,
      routineModules: [
        ...prev.routineModules,
        {
          id: `opt-mod-${Date.now()}`,
          key: `custom_${Date.now()}`,
          title: payload.title,
          durationMin: payload.durationMin,
          isEnabled: payload.isEnabled ?? true,
          sortOrder: prev.routineModules.length + 1,
        },
      ],
    }),
  });
}

export function useUpdateRoutineModule() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: { id: string; title?: string; durationMin?: number; isEnabled?: boolean }) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/routines/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: payload.title,
          durationMin: payload.durationMin,
          isEnabled: payload.isEnabled,
        }),
      }),
    optimisticUpdate: (prev, payload) => ({
      ...prev,
      routineModules: prev.routineModules.map((m) =>
        m.id === payload.id
          ? {
              ...m,
              ...(payload.title !== undefined ? { title: payload.title } : {}),
              ...(payload.durationMin !== undefined ? { durationMin: payload.durationMin } : {}),
              ...(payload.isEnabled !== undefined ? { isEnabled: payload.isEnabled } : {}),
            }
          : m
      ),
    }),
  });
}

export function useDeleteRoutineModule() {
  return useOptimisticSnapshotMutation({
    mutationFn: (id: string) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/routines/${id}`, {
        method: 'DELETE',
      }),
    optimisticUpdate: (prev, id) => ({
      ...prev,
      routineModules: prev.routineModules.filter((m) => m.id !== id),
    }),
  });
}

export function useCreateStop() {
  return useOptimisticSnapshotMutation({
    mutationFn: (payload: {
      name: string;
      lat: number;
      lng: number;
      walkFromHomeMin: number;
      walkFromCollegeMin: number;
      routeNumbers: string[];
      direction: Direction;
    }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings/stops', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    optimisticUpdate: (prev, payload) => ({
      ...prev,
      stops: [
        ...prev.stops,
        {
          id: `opt-stop-${Date.now()}`,
          ...payload,
        },
      ],
    }),
  });
}

export function useDeleteStop() {
  return useOptimisticSnapshotMutation({
    mutationFn: (id: string) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/stops/${id}`, {
        method: 'DELETE',
      }),
    optimisticUpdate: (prev, id) => ({
      ...prev,
      stops: prev.stops.filter((s) => s.id !== id),
    }),
  });
}
