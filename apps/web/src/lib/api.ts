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
import { getTelegramInitData } from './telegram';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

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

export function useCommuteSnapshot(direction?: Direction, targetArrival?: string | null) {
  return useQuery({
    queryKey: snapshotQueryKey(direction, targetArrival),
    queryFn: () => {
      const qs = new URLSearchParams();
      if (direction) qs.set('direction', direction);
      if (targetArrival) qs.set('targetArrival', targetArrival);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return apiFetch<CommuteSnapshotResponse>(`/v1/commute/snapshot${suffix}`);
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  });
}

function useSnapshotSync() {
  const queryClient = useQueryClient();
  return (updated: CommuteSnapshotResponse) => {
    queryClient.setQueriesData<CommuteSnapshotResponse>(
      { queryKey: ['commute-snapshot'] },
      (prev) => (prev ? { ...updated, direction: prev.direction } : updated)
    );
    void queryClient.invalidateQueries({ queryKey: ['commute-snapshot'] });
  };
}

export function useToggleRoutine() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (payload: { moduleId: string; isEnabled: boolean }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/routine/toggle', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: sync,
  });
}

export function useLockAlarm() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: () =>
      apiFetch<{
        alarmLocked: boolean;
        alarmTime: string | null;
        automationTag: string | null;
        snapshot: CommuteSnapshotResponse;
      }>('/v1/alarm/lock', { method: 'POST' }),
    onSuccess: (res) => sync(res.snapshot),
  });
}

export function useShiftDelay() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (delayOffsetMin: number) =>
      apiFetch<CommuteSnapshotResponse>('/v1/delay', {
        method: 'POST',
        body: JSON.stringify({ delayOffsetMin }),
      }),
    onSuccess: sync,
  });
}

export function useTripAction() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (payload: { action: 'START' | 'SKIP_BUS' | 'ARRIVE' | 'RESET'; vehicleKey?: string }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/trip/action', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: sync,
  });
}

export function useSubmitFeedback() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (payload: { routeNumber: string; stopId: string; crowdingLevel: CrowdingLevel }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/feedback', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: sync,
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

export function useUpdateSettings() {
  const sync = useSnapshotSync();
  return useMutation({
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
    }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: sync,
  });
}

export function useUpsertSchedule() {
  const sync = useSnapshotSync();
  return useMutation({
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
    onSuccess: sync,
  });
}

export function useCreateRoutineModule() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (payload: { title: string; durationMin: number; isEnabled?: boolean }) =>
      apiFetch<CommuteSnapshotResponse>('/v1/settings/routines', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: sync,
  });
}

export function useUpdateRoutineModule() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (payload: { id: string; title?: string; durationMin?: number; isEnabled?: boolean }) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/routines/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: payload.title,
          durationMin: payload.durationMin,
          isEnabled: payload.isEnabled,
        }),
      }),
    onSuccess: sync,
  });
}

export function useDeleteRoutineModule() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/routines/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: sync,
  });
}

export function useCreateStop() {
  const sync = useSnapshotSync();
  return useMutation({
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
    onSuccess: sync,
  });
}

export function useDeleteStop() {
  const sync = useSnapshotSync();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<CommuteSnapshotResponse>(`/v1/settings/stops/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: sync,
  });
}
