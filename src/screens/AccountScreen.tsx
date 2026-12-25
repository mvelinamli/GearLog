import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useGarage } from '../context/GarageContext';
import { formatCurrencyTR } from '../utils/formatters';

export function AccountScreen() {
  const { user, signOut } = useAuth();
  const { stats, refreshAll, refreshing } = useGarage();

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

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Garaj Özeti</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Kayıtlı Araç</Text>
          <Text style={styles.rowValue}>{stats.totalVehicles}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Toplam Bakım Kaydı</Text>
          <Text style={styles.rowValue}>{stats.totalRecords}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Toplam Harcama</Text>
          <Text style={styles.rowValue}>{formatCurrencyTR(stats.totalSpend)}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Güvenlik ve Gizlilik</Text>
        <View style={styles.securityItem}>
          <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.success} />
          <Text style={styles.securityText}>
            Tüm araç ve bakım verileri Supabase Row Level Security (RLS) ile
            yalnızca hesap sahibine açıktır.
          </Text>
        </View>
        <View style={styles.securityItem}>
          <Ionicons name="lock-closed-outline" size={18} color={COLORS.info} />
          <Text style={styles.securityText}>
            Fatura fotoğrafları özel depolama alanında kullanıcı klasöründe
            saklanır ve süreli imzalı bağlantılarla görüntülenir.
          </Text>
        </View>
        <View style={styles.securityItem}>
          <Ionicons name="phone-portrait-outline" size={18} color={COLORS.accent} />
          <Text style={styles.securityText}>
            GearLog v1.0.0 • Paket: com.mvelinamli.gearlog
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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: 36,
  },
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
  profileInfo: {
    flex: 1,
  },
  email: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.white,
  },
  userId: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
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
    marginBottom: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  rowLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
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
  actionBtn: {
    marginBottom: SPACING.md,
  },
});
