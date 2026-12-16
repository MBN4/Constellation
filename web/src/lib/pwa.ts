import { useEffect, useState } from "react";

/** Register the app-shell service worker in production builds only. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const start = () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline shell is optional; never block the app on it */
    });
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

export type NotifyState = "unsupported" | "default" | "granted" | "denied";

export function notificationState(): NotifyState {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission as NotifyState;
}

/** Ask the browser once; resolves to the permission that ended up in force. */
export async function requestNotifications(): Promise<NotifyState> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return notificationState();
  try {
    return (await Notification.requestPermission()) as NotifyState;
  } catch {
    return notificationState();
  }
}

/** Only speak up when the reader is looking somewhere else. */
export function notifyCompletion(title: string, body: string): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (!document.hidden) return;
  try {
    const note = new Notification(title, {
      body: body.length > 140 ? `${body.slice(0, 137)}…` : body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "constellation-reply",
      silent: false,
    });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  } catch {
    /* some browsers require a service worker notification; silence is fine */
  }
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}
