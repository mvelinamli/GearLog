import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { requestNotificationPermission } from '../services/notificationsService';
import { formatCurrencyTR } from '../utils/formatters';

const DAY_THRESHOLDS = [15, 30, 60] as const;
const KM_THRESHOLDS = [500, 1000, 2000] as const;

export function AccountScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, signOut } = useAuth();
  const {
    stats,
    notificationSettings,
    pendingQueueCount,
    conflicts,
    isOfflineMode,
    refreshAll,
    syncPendingQueue,
    resolveConflict,
    updateNotificationSettings,
    refreshing,
  } = useGarage();
  const [syncing, setSyncing] = useState(false);

  const handleToggleNotifications = async (nextEnabled: boolean) => {
    if (nextEnabled) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert(
          'Bildirim İzni Gerekli',
          'Yerel bakım hatırlatmaları için iOS Ayarlar üzerinden GearLog bildirim iznini etkinleştirin.'
        );
        return;
      }
    }
    await updateNotificationSettings({
      ...notificationSettings,
      enabled: nextEnabled,
    });
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const count = await syncPendingQueue();
      await refreshAll();
      Alert.alert(
        'Senkronizasyon',
        count > 0
          ? `${count} bekleyen işlem sunucuya aktarıldı.`
          : 'Tüm kayıtlar güncel.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Çıkış Yap',
      'Hesabınızdan çıkış yapmak istediğinize emin misiniz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Çıkış Yap',
          style: 'destructive',
          onPress: () => {
            void signOut();
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Ionicons name="person-outline" size={30} color={COLORS.accent} />
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.email} numberOfLines={1}>
            {user?.email ?? 'Oturum açık'}
          </Text>
          <Text style={styles.userId}>
            Kullanıcı Kimliği: {user?.id ? `${user.id.slice(0, 8)}...` : '—'}
          </Text>
        </View>
      </View>

      {isOfflineMode || pendingQueueCount > 0 ? (
        <View style={styles.syncCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Çevrimdışı Senkronizasyon</Text>
            <Text style={styles.queueBadge}>{pendingQueueCount} bekliyor</Text>
          </View>
          <Text style={styles.helperText}>
            Bekleyen değişiklikler cihazınızda güvenle saklanır ve bağlantı
            sağlandığında otomatik gönderilir.
          </Text>
          <Button
            title="Şimdi Senkronize Et"
            variant="accent"
            loading={syncing}
            onPress={() => void handleManualSync()}
          />
        </View>
      ) : null}

      {conflicts.length > 0 ? (
        <View style={styles.conflictCard}>
          <Text style={styles.conflictTitle}>
            Çakışma Çözümü Gerekiyor ({conflicts.length})
          </Text>
          {conflicts.map((c) => (
            <View key={c.id} style={styles.conflictItem}>
              <Text style={styles.conflictMsg}>{c.message}</Text>
              <View style={styles.conflictBtns}>
                <Button
                  title="Yerel Veriyi Koru"
                  variant="accent"
                  onPress={() => void resolveConflict(c.id, 'keepLocal')}
                  style={styles.flex}
                />
                <Button
                  title="Sunucuyu Koru"
                  variant="secondary"
                  onPress={() => void resolveConflict(c.id, 'keepServer')}
                  style={styles.flex}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Garaj Özeti</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Kayıtlı Araç</Text>
          <Text style={styles.rowValue}>{stats.totalVehicles}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Bakım / Yakıt / Belge</Text>
          <Text style={styles.rowValue}>
            {stats.totalRecords} / {stats.totalFuelLogs} / {stats.totalDocuments}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Toplam Sahip Olma (TCO)</Text>
          <Text style={styles.rowValue}>{formatCurrencyTR(stats.totalSpend)}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Yerel Hatırlatma Bildirimleri</Text>
          <Switch
            value={notificationSettings.enabled}
            onValueChange={(val) => void handleToggleNotifications(val)}
            accessibilityLabel="Yerel bakım bildirimlerini aç veya kapat"
          />
        </View>
        <Text style={styles.helperText}>
          Tarih bildirimleri yerel olarak planlanır; kilometre uyarıları yalnızca
          uygulama ön planda kilometre güncellendiğinde kontrol edilir.
        </Text>

        <Text style={styles.subLabel}>Gün Eşiği</Text>
        <View style={styles.pillRow}>
          {DAY_THRESHOLDS.map((days) => {
            const active = notificationSettings.daysThreshold === days;
            return (
              <Pressable
                key={days}
                onPress={() =>
                  void updateNotificationSettings({
                    ...notificationSettings,
                    daysThreshold: days,
                  })
                }
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {days} gün
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.subLabel}>Kilometre Eşiği</Text>
        <View style={styles.pillRow}>
          {KM_THRESHOLDS.map((km) => {
            const active = notificationSettings.kmThreshold === km;
            return (
              <Pressable
                key={km}
                onPress={() =>
                  void updateNotificationSettings({
                    ...notificationSettings,
                    kmThreshold: km,
                  })
                }
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {km} km
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Button
        title="Bakım Şablonlarım (Motosiklet / Otomobil)"
        variant="secondary"
        onPress={() => navigation.navigate('ServiceTemplates')}
        style={styles.actionBtn}
      />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Güvenlik ve Gizlilik</Text>
        <View style={styles.securityItem}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={COLORS.success}
          />
          <Text style={styles.securityText}>
            Oturum belirteçleri cihaz güvenli deposunda (iOS Keychain / SecureStore)
            saklanır; tüm tablolar zorunlu Supabase RLS ile korunur.
          </Text>
        </View>
        <View style={styles.securityItem}>
          <Ionicons name="lock-closed-outline" size={18} color={COLORS.info} />
          <Text style={styles.securityText}>
            Fatura ve belge fotoğrafları yalnızca kullanıcıya özel klasörde
            saklanır ve geçici imzalı bağlantılarla görüntülenir.
          </Text>
        </View>
        <View style={styles.securityItem}>
          <Ionicons
            name="phone-portrait-outline"
            size={18}
            color={COLORS.accent}
          />
          <Text style={styles.securityText}>
            GearLog v1.1.0 • Paket: com.mvelinamli.gearlog
          </Text>
        </View>
      </View>

      <Button
        title="Verileri Yenile"
        variant="secondary"
        onPress={() => void refreshAll()}
        loading={refreshing}
        style={styles.actionBtn}
      />

      <Button
        title="Çıkış Yap"
        variant="danger"
        onPress={handleSignOut}
        testID="sign-out-button"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 36 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInfo: { flex: 1 },
  email: { fontSize: 16, fontWeight: '700', color: COLORS.white },
  userId: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  syncCard: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  queueBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.warning,
  },
  conflictCard: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  conflictTitle: { fontSize: 15, fontWeight: '800', color: COLORS.danger },
  conflictItem: { gap: SPACING.sm, paddingTop: SPACING.xs },
  conflictMsg: { fontSize: 13, color: COLORS.text },
  conflictBtns: { flexDirection: 'row', gap: SPACING.sm },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: SPACING.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  helperText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.sm,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    marginTop: SPACING.xs,
    marginBottom: 6,
  },
  pillRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
  pill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceMuted,
  },
  pillActive: { backgroundColor: COLORS.primary },
  pillText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  pillTextActive: { color: COLORS.white },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  rowLabel: { fontSize: 14, color: COLORS.textSecondary },
  rowValue: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  securityItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  actionBtn: { marginBottom: SPACING.md },
});
