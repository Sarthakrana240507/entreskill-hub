/** Fired after the signed-in user's notifications change, so the header badge can refresh. */
export const NOTIFICATIONS_CHANGED = "entreskill:notifications-changed";

export function announceNotificationsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}
