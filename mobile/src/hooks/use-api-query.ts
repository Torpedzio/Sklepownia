import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { api, ApiError } from '@/lib/api';
import { fetchQuery, readQuery, subscribeQuery } from '@/lib/query-cache';

/** While a shop gets a new key, its screens load by themselves once it's there. */
const CONNECTING_MS = 4000;

type Options<T> = {
  /** Ms until the next refetch, or false to stop polling. */
  refetchInterval?: (data: T | undefined) => number | false;
  /** E.g. off until the user signs in. */
  enabled?: boolean;
};

/** `GET path`, loaded on every visit; a reopened screen shows cached data (shared by path) until fresh arrives. */
export function useApiQuery<T>(path: string, { refetchInterval, enabled = true }: Options<T> = {}) {
  const subscribe = useCallback((onChange: () => void) => subscribeQuery(path, onChange), [path]);
  const getEntry = useCallback(() => readQuery(path), [path]);
  const entry = useSyncExternalStore(subscribe, getEntry, getEntry);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // The entry when this screen started showing `path`; while unchanged, it's from an earlier visit.
  const [opened, setOpened] = useState({ path, entry });
  if (opened.path !== path) setOpened({ path, entry });

  const fetchData = useCallback(
    async (force = false) => {
      if (!enabled) return;
      const load = () =>
        api<T>(path).catch((e: unknown) => {
          throw e instanceof ApiError ? e : new ApiError(0, null);
        });
      await fetchQuery(path, load, { force });
    },
    [path, enabled],
  );

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData]),
  );

  const data = enabled ? (entry.data as T | undefined) : undefined;
  const error = enabled ? entry.error : null;
  const interval = refetchInterval?.(data) || (error?.data?.code === 'connecting' && CONNECTING_MS);
  // Every answer, an error too, sets the next poll.
  useEffect(() => {
    if (!interval) return;
    const timer = setTimeout(fetchData, interval);
    return () => clearTimeout(timer);
  }, [entry, interval, fetchData]);

  // After a change: an earlier request may still be on its way, so this one doesn't join it.
  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    await fetchData(true);
    setIsRefreshing(false);
  }, [fetchData]);

  return {
    data,
    error,
    isLoading: data === undefined && error === null,
    /** A copy from an earlier visit; the fresh one is on its way. */
    isStale: data !== undefined && entry === opened.entry,
    isRefreshing,
    refresh,
  };
}
