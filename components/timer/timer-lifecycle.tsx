"use client";

import { useEffect } from "react";
import {
  pausePersistedTimerOnExit,
  reconcilePersistedTimerOnLoad,
  touchPersistedTimerHeartbeat,
} from "@/lib/timer-storage";

const HEARTBEAT_MS = 5000;

/**
 * Mounted once in the app shell so that exiting the browser or closing the tab
 * pauses any running timer regardless of which page the user is on.
 */
export function TimerLifecycle() {
  useEffect(() => {
    reconcilePersistedTimerOnLoad();

    function onPageHide() {
      pausePersistedTimerOnExit();
    }

    function onVisibilityChange() {
      touchPersistedTimerHeartbeat();
    }

    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const heartbeat = window.setInterval(
      touchPersistedTimerHeartbeat,
      HEARTBEAT_MS,
    );

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(heartbeat);
    };
  }, []);

  return null;
}
