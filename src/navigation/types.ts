import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  GarageTab: undefined;
  MaintenanceTab: undefined;
  StatisticsTab: undefined;
  AccountTab: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  VehicleDetail: { vehicleId: string };
  VehicleForm: { vehicleId?: string };
  MaintenanceForm: { vehicleId?: string; recordId?: string };
  DocumentForm: { vehicleId?: string; docId?: string };
  FuelForm: { vehicleId?: string; logId?: string };
  ServiceTemplates: undefined;
};
