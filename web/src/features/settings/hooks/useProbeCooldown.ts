import { useEffect } from 'react';
import { useSignal } from '@preact/signals-react';

/**
 * Manages a 1-second countdown timer for rate-limited query probe buttons.
 *
 * @returns Remaining cooldown seconds and a `startCooldown` setter.
 */
export function useProbeCooldown() {
  const remainingSeconds = useSignal(0);
  const isActive = remainingSeconds.value > 0;

  useEffect(() => {
    if (!isActive) return;
    const timerId = window.setInterval(() => {
      if (remainingSeconds.value <= 1) {
        remainingSeconds.value = 0;
        window.clearInterval(timerId);
        return;
      }
      remainingSeconds.value -= 1;
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [isActive, remainingSeconds]);

  const startCooldown = (seconds: number) => {
    remainingSeconds.value = Math.max(0, Math.ceil(seconds));
  };

  return {
    remainingSeconds: remainingSeconds.value,
    startCooldown,
  };
}
