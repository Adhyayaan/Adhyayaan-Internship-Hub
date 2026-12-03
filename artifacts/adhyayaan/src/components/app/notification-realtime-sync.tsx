import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { getGetNotificationPreferencesQueryKey, getListNotificationsQueryKey, useGetNotificationPreferences, type Notification, type NotificationList } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/app";
import { subscribeChatRealtime } from "@/lib/chat-realtime";
import { toast } from "@/hooks/use-toast";

function isNotification(value: unknown): value is Notification {
  if (!value || typeof value !== "object") return false;
  const notification = value as Partial<Notification>;
  return typeof notification.id === "string"
    && typeof notification.title === "string"
    && typeof notification.body === "string"
    && typeof notification.href === "string"
    && typeof notification.createdAt === "string";
}

export function NotificationRealtimeSync() {
  const { user } = useAuth();
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const locationRef = useRef(location);
  const setLocationRef = useRef(setLocation);
  const browserEnabledRef = useRef(false);
  const preferences = useGetNotificationPreferences({
    query: {
      enabled: !!user,
      queryKey: getGetNotificationPreferencesQueryKey(),
      staleTime: 30_000,
      refetchOnMount: "always",
    },
  });

  useEffect(() => {
    locationRef.current = location;
    setLocationRef.current = setLocation;
    browserEnabledRef.current = !!preferences.data?.browserNotificationsEnabled;
  }, [location, preferences.data?.browserNotificationsEnabled, setLocation]);

  useEffect(() => {
    if (!user) return;
    const listKey = getListNotificationsQueryKey();
    return subscribeChatRealtime(user.id, (event) => {
      if (event.type === "resync" || (event.type === "connection" && event.reconnected) || event.type === "notification.refresh") {
        void queryClient.invalidateQueries({ queryKey: listKey });
        return;
      }
      if (event.type !== "notification.created" || !isNotification(event.notification)) return;
      const notification = event.notification;
      const currentList = queryClient.getQueryData<NotificationList>(listKey);
      if (!currentList) {
        void queryClient.invalidateQueries({ queryKey: listKey });
      } else {
        queryClient.setQueryData<NotificationList>(listKey, (current) => {
          if (!current) return current;
        const alreadyExists = current.items.some((item) => item.id === notification.id);
        return {
          items: [notification, ...current.items.filter((item) => item.id !== notification.id)].slice(0, 50),
          unreadCount: current.unreadCount + (alreadyExists || notification.readAt ? 0 : 1),
        };
        });
      }

      const shouldUseBrowser = browserEnabledRef.current
        && document.hidden
        && "Notification" in window
        && window.Notification.permission === "granted";
      if (shouldUseBrowser) {
        const browserNotification = new window.Notification(notification.title, {
          body: notification.body,
          tag: `adhyayaan-${notification.id}`,
        });
        browserNotification.onclick = () => {
          window.focus();
          setLocationRef.current(notification.href);
          browserNotification.close();
        };
      } else if (locationRef.current !== "/notifications") {
        toast({ title: notification.title, description: notification.body || "Open Notifications to view the update." });
      }
    });
  }, [queryClient, user]);

  return null;
}
