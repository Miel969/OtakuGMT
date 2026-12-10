import { useEffect, useState } from 'react';

export interface CountdownValue {
  /** Whole seconds remaining, clamped at 0. */
  totalSeconds: number;
  /** All hours remaining; may exceed 24. */
  totalHours: number;
  /** Days remaining. */
  days: number;
  /** Hours within the current day (0-23). */
  hours: number;
  minutes: number;
  seconds: number;
  isAired: boolean;
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

const ZERO: CountdownValue = {
  totalSeconds: 0,
  totalHours: 0,
  days: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
  isAired: true,
};

function compute(targetUnixSeconds: number): CountdownValue {
  const diff = Math.max(0, targetUnixSeconds - Math.floor(Date.now() / 1000));
  return {
    totalSeconds: diff,
    totalHours: Math.floor(diff / 3600),
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
    minutes: Math.floor((diff % 3600) / 60),
    seconds: diff % 60,
    isAired: diff <= 0,
  };
}

export function useCountdown(
  targetUnixSeconds: number | null | undefined,
  intervalMs = 1000
): CountdownValue {
  const [value, setValue] = useState<CountdownValue>(() =>
    targetUnixSeconds ? compute(targetUnixSeconds) : ZERO
  );

  useEffect(() => {
    if (!targetUnixSeconds) {
      setValue(ZERO);
      return;
    }
    setValue(compute(targetUnixSeconds));
    const timer = setInterval(() => setValue(compute(targetUnixSeconds)), intervalMs);
    return () => clearInterval(timer);
  }, [targetUnixSeconds, intervalMs]);

  return value;
}
