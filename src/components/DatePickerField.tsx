import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import {
  formatDateTR,
  getTodayIsoDate,
  isValidIsoDate,
} from '../utils/formatters';

interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  required?: boolean;
  allowClear?: boolean;
  error?: string;
  testID?: string;
}

function isoToDate(iso: string): Date {
  if (isValidIsoDate(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  return new Date();
}

export function DatePickerField({
  label,
  value,
  onChange,
  required = false,
  allowClear = false,
  error,
  testID,
}: DatePickerFieldProps) {
  const [open, setOpen] = useState(false);

  const handlePickerChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
    }
    if (event.type === 'dismissed') {
      setOpen(false);
      return;
    }
    if (selected) {
      onChange(getTodayIsoDate(selected));
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>

      <View style={styles.row}>
        <Pressable
          onPress={() => setOpen((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel={`${label} seç`}
          testID={testID}
          style={[styles.trigger, error ? styles.triggerError : null]}
        >
          <Ionicons name="calendar-outline" size={18} color={COLORS.primary} />
          <Text style={[styles.valueText, !value && styles.placeholder]}>
            {value ? formatDateTR(value) : 'Tarih seçin'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            onChange(getTodayIsoDate());
            setOpen(false);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label} için bugünü seç`}
          style={styles.quickBtn}
        >
          <Text style={styles.quickBtnText}>Bugün</Text>
        </Pressable>

        {allowClear && value ? (
          <Pressable
            onPress={() => {
              onChange('');
              setOpen(false);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${label} temizle`}
            style={styles.clearBtn}
          >
            <Ionicons name="close" size={18} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {open ? (
        <View style={styles.pickerWrap}>
          <DateTimePicker
            value={isoToDate(value)}
            mode="date"
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            locale="tr-TR"
            onChange={handlePickerChange}
          />
          {Platform.OS === 'ios' ? (
            <Pressable
              onPress={() => setOpen(false)}
              style={styles.doneBtn}
              accessibilityRole="button"
            >
              <Text style={styles.doneBtnText}>Tamam</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 6,
  },
  required: {
    color: COLORS.danger,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  trigger: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
  },
  triggerError: {
    borderColor: COLORS.danger,
  },
  valueText: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: '500',
  },
  placeholder: {
    color: COLORS.textMuted,
    fontWeight: '400',
  },
  quickBtn: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  clearBtn: {
    width: 44,
    minHeight: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerWrap: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: SPACING.sm,
  },
  doneBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primary,
  },
  doneBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  error: {
    marginTop: 4,
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '500',
  },
});
