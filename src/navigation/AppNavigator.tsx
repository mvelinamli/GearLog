import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { AccountScreen } from '../screens/AccountScreen';
import { AuthScreen } from '../screens/AuthScreen';
import { DocumentFormScreen } from '../screens/DocumentFormScreen';
import { FuelFormScreen } from '../screens/FuelFormScreen';
import { GarageScreen } from '../screens/GarageScreen';
import { MaintenanceFormScreen } from '../screens/MaintenanceFormScreen';
import { MaintenanceListScreen } from '../screens/MaintenanceListScreen';
import { ServiceTemplatesScreen } from '../screens/ServiceTemplatesScreen';
import { StatisticsScreen } from '../screens/StatisticsScreen';
import { VehicleDetailScreen } from '../screens/VehicleDetailScreen';
import { VehicleFormScreen } from '../screens/VehicleFormScreen';
import { MainTabParamList, RootStackParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: COLORS.primary },
        headerTintColor: COLORS.white,
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: COLORS.accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.borderLight,
        },
        tabBarIcon: ({ color, size }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'car-sport-outline';
          if (route.name === 'GarageTab') iconName = 'car-sport-outline';
          else if (route.name === 'MaintenanceTab') iconName = 'construct-outline';
          else if (route.name === 'StatisticsTab') iconName = 'stats-chart-outline';
          else if (route.name === 'AccountTab') iconName = 'person-circle-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="GarageTab"
        component={GarageScreen}
        options={{ title: 'Garajım', tabBarLabel: 'Garaj' }}
      />
      <Tab.Screen
        name="MaintenanceTab"
        component={MaintenanceListScreen}
        options={{ title: 'Bakımlar', tabBarLabel: 'Bakımlar' }}
      />
      <Tab.Screen
        name="StatisticsTab"
        component={StatisticsScreen}
        options={{ title: 'İstatistikler', tabBarLabel: 'İstatistik' }}
      />
      <Tab.Screen
        name="AccountTab"
        component={AccountScreen}
        options={{ title: 'Hesap', tabBarLabel: 'Hesap' }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Oturum kontrol ediliyor...</Text>
      </View>
    );
  }

  return (
    <NavigationContainer>
      {user ? (
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.primary },
            headerTintColor: COLORS.white,
            headerTitleStyle: { fontWeight: '700' },
            headerBackTitle: 'Geri',
          }}
        >
          <Stack.Screen
            name="MainTabs"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="VehicleDetail"
            component={VehicleDetailScreen}
            options={{ title: 'Araç Paneli' }}
          />
          <Stack.Screen
            name="VehicleForm"
            component={VehicleFormScreen}
            options={({ route }) => ({
              title: route.params?.vehicleId ? 'Aracı Düzenle' : 'Yeni Araç Ekle',
            })}
          />
          <Stack.Screen
            name="MaintenanceForm"
            component={MaintenanceFormScreen}
            options={({ route }) => ({
              title: route.params?.recordId
                ? 'Bakım Kaydını Düzenle'
                : 'Yeni Bakım Kaydı',
            })}
          />
          <Stack.Screen
            name="DocumentForm"
            component={DocumentFormScreen}
            options={({ route }) => ({
              title: route.params?.docId ? 'Belgeyi Düzenle' : 'Yeni Belge Ekle',
            })}
          />
          <Stack.Screen
            name="FuelForm"
            component={FuelFormScreen}
            options={({ route }) => ({
              title: route.params?.logId ? 'Yakıt Kaydını Düzenle' : 'Yakıt Ekle',
            })}
          />
          <Stack.Screen
            name="ServiceTemplates"
            component={ServiceTemplatesScreen}
            options={{ title: 'Bakım Şablonlarım' }}
          />
        </Stack.Navigator>
      ) : (
        <AuthScreen />
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#CBD5E1',
    fontSize: 14,
  },
});
