import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { MaintenanceReminder, NotificationSettings } from '../types/models';
import { formatDateTR, formatKmTR } from '../utils/formatters';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  daysThreshold: 30,
  kmThreshold: 1000,
};

const settingsKey = (userId: string) => `gearlog_notif_settings_v1_${userId}`;
const kmNotifiedKey = (userId: string) => `gearlog_km_notified_v1_${userId}`;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function loadNotificationSettings(
  userId: string
): Promise<NotificationSettings> {
  const raw = await AsyncStorage.getItem(settingsKey(userId));
  if (!raw) return DEFAULT_NOTIFICATION_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
    return {
      enabled: Boolean(parsed.enabled),
      daysThreshold:
        typeof parsed.daysThreshold === 'number' && parsed.daysThreshold >= 1
          ? parsed.daysThreshold
          : DEFAULT_NOTIFICATION_SETTINGS.daysThreshold,
      kmThreshold:
        typeof parsed.kmThreshold === 'number' && parsed.kmThreshold >= 100
          ? parsed.kmThreshold
          : DEFAULT_NOTIFICATION_SETTINGS.kmThreshold,
    };
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

export async function saveNotificationSettings(
  userId: string,
  settings: NotificationSettings
): Promise<void> {
  await AsyncStorage.setItem(settingsKey(userId), JSON.stringify(settings));
}

export async function requestNotificationPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

/**
 * Cancels all scheduled notifications belonging to a specific user (or all GearLog
 * scheduled notifications on sign-out so a signed-out user's reminders never fire
 * for another user on the same device).
 */
export async function clearScheduledNotificationsForUser(
  userId?: string
): Promise<void> {
  try {
    if (!userId) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      const owner = item.content.data?.userId;
      if (!owner || owner === userId) {
        await Notifications.cancelScheduledNotificationAsync(
          item.identifier
        ).catch(() => {});
      }
    }
  } catch {
    // Non-blocking on unsupported runtimes
  }
}

export async function syncLocalDateNotifications(
  userId: string,
  reminders: MaintenanceReminder[],
  settings: NotificationSettings
): Promise<number> {
  await clearScheduledNotificationsForUser(userId);

  if (!settings.enabled) {
    return 0;
  }

  let scheduledCount = 0;
  const now = new Date();

  for (const rem of reminders) {
    if (!rem.nextServiceDate) continue;
    const [y, m, d] = rem.nextServiceDate.split('-').map(Number);
    if (!y || !m || !d) continue;

    const dueDate = new Date(y, m - 1, d, 9, 0, 0);
    const alertDate = new Date(dueDate.getTime());
    alertDate.setDate(alertDate.getDate() - settings.daysThreshold);

    const triggerDate =
      alertDate > now ? alertDate : dueDate > now ? dueDate : null;
    if (!triggerDate) continue;

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `GearLog Hatırlatma: ${rem.vehicleLabel}`,
          body: `${rem.maintenanceType} için hedef tarih: ${formatDateTR(
            rem.nextServiceDate
          )}`,
          data: {
            userId,
            recordId: rem.recordId,
            vehicleId: rem.vehicleId,
            source: rem.source,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
      scheduledCount += 1;
    } catch {
      // Non-blocking on unsupported runtimes
    }
  }

  return scheduledCount;
}

export async function checkForegroundKmReminders(
  userId: string,
  reminders: MaintenanceReminder[],
  settings: NotificationSettings
): Promise<number> {
  if (!settings.enabled) return 0;

  let notifiedMap: Record<string, string> = {};
  try {
    const raw = await AsyncStorage.getItem(kmNotifiedKey(userId));
    if (raw) notifiedMap = JSON.parse(raw) as Record<string, string>;
  } catch {
    notifiedMap = {};
  }

  let sent = 0;
  for (const rem of reminders) {
    if (rem.kmRemaining === null || rem.nextServiceKm === null) continue;
    if (rem.status !== 'overdue' && rem.status !== 'upcoming') continue;
    if (rem.kmRemaining > settings.kmThreshold) continue;

    const fingerprint = `${rem.status}:${rem.nextServiceKm}`;
    if (notifiedMap[rem.recordId] === fingerprint) continue;

    try {
      const kmMsg =
        rem.kmRemaining <= 0
          ? `${formatKmTR(Math.abs(rem.kmRemaining))} aşıldı`
          : `${formatKmTR(rem.kmRemaining)} kaldı`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title:
            rem.status === 'overdue'
              ? `Gecikmiş KM Bakımı: ${rem.vehicleLabel}`
              : `Yaklaşan KM Bakımı: ${rem.vehicleLabel}`,
          body: `${rem.maintenanceType} (${formatKmTR(
            rem.nextServiceKm
          )} — ${kmMsg})`,
          data: { userId, recordId: rem.recordId, vehicleId: rem.vehicleId },
        },
        trigger: null,
      });
      notifiedMap[rem.recordId] = fingerprint;
      sent += 1;
    } catch {
      // Non-blocking
    }
  }

  if (sent > 0) {
    await AsyncStorage.setItem(
      kmNotifiedKey(userId),
      JSON.stringify(notifiedMap)
    ).catch(() => {});
  }

  return sent;
}
