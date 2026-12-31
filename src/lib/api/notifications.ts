import { apiRequest } from "./http";

export type NotificationCategory =
  | "SYSTEM"
  | "APPOINTMENT"
  | "BILLING"
  | "INVENTORY"
  | "HR"
  | "MARKETING"
  | "GENERAL";

export interface ApiNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: NotificationCategory;
  link: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export function listNotifications(unreadOnly = false): Promise<ApiNotification[]> {
  return apiRequest(`/notifications${unreadOnly ? "?unread=true" : ""}`);
}

export function getUnreadCount(): Promise<{ count: number }> {
  return apiRequest("/notifications/unread-count");
}

export function markNotificationRead(id: string): Promise<{ id: string; isRead: boolean }> {
  return apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH", body: "{}" });
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return apiRequest("/notifications/read-all", { method: "PATCH", body: "{}" });
}

export function sendNotification(input: {
  userId: string;
  title: string;
  body: string;
  category?: NotificationCategory;
  link?: string;
}): Promise<ApiNotification> {
  return apiRequest("/notifications", { method: "POST", body: JSON.stringify(input) });
}
