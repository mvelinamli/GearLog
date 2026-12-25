import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { EmptyState } from '../components/EmptyState';
import { MaintenanceCard } from '../components/MaintenanceCard';
import { VehicleCard } from '../components/VehicleCard';
import { AuthScreen } from '../screens/AuthScreen';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

const mockSignIn = jest.fn();
const mockSignUp = jest.fn();

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    session: null,
    user: null,
    loading: false,
    isConfigured: true,
    signIn: mockSignIn,
    signUp: mockSignUp,
    signOut: jest.fn(),
  }),
}));

describe('GearLog UI components & AuthScreen', () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockSignUp.mockReset();
  });

  test('renders VehicleCard with Turkish labels and triggers onPress', async () => {
    const onPress = jest.fn();
    const { getByText } = await render(
      <VehicleCard
        vehicle={{
          id: 'v1',
          user_id: 'u1',
          vehicle_type: 'motorcycle',
          make: 'Honda',
          model: 'CB650R',
          year: 2024,
          plate: '34 MOT 650',
          mileage: 8500,
          notes: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        }}
        recordCount={3}
        totalSpend={4500}
        hasUrgentReminder
        onPress={onPress}
      />
    );

    expect(getByText('Honda CB650R')).toBeTruthy();
    expect(getByText('Motosiklet')).toBeTruthy();
    expect(getByText('8.500 km')).toBeTruthy();
    expect(getByText('Yaklaşan veya gecikmiş bakım var')).toBeTruthy();

    await fireEvent.press(getByText('Honda CB650R'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('renders MaintenanceCard with invoice button and actions', async () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    const onViewInvoice = jest.fn();

    const { getByText } = await render(
      <MaintenanceCard
        record={{
          id: 'r1',
          user_id: 'u1',
          vehicle_id: 'v1',
          maintenance_date: '2026-12-20',
          maintenance_type: 'Yağ ve Filtre Değişimi',
          cost: 2750,
          mileage_at_service: 8500,
          notes: 'Motul 7100 10W-40',
          next_service_date: '2027-06-20',
          next_service_km: 14500,
          invoice_path: 'u1/v1/fatura-1.jpg',
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        }}
        vehicleLabel="Honda CB650R"
        onEdit={onEdit}
        onDelete={onDelete}
        onViewInvoice={onViewInvoice}
      />
    );

    expect(getByText('Yağ ve Filtre Değişimi')).toBeTruthy();
    expect(getByText('2.750,00 ₺')).toBeTruthy();

    await fireEvent.press(getByText('Faturayı Gör'));
    expect(onViewInvoice).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('Düzenle'));
    expect(onEdit).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('Sil'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  test('renders EmptyState with CTA button', async () => {
    const onAction = jest.fn();
    const { getByText } = await render(
      <EmptyState
        icon="car-sport-outline"
        title="Henüz araç yok"
        description="İlk aracınızı ekleyin."
        actionLabel="Araç Ekle"
        onAction={onAction}
      />
    );

    await fireEvent.press(getByText('Araç Ekle'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  test('validates AuthScreen inputs in Turkish before calling signIn', async () => {
    const { getByTestId, getByText } = await render(<AuthScreen />);
    await fireEvent.press(getByTestId('auth-submit-button'));
    expect(getByText('E-posta adresi zorunludur.')).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('supports immediate signup with email and password without email confirmation notice', async () => {
    mockSignUp.mockResolvedValue({ error: null, needsEmailConfirmation: false });

    const { getByTestId, getByText, queryByTestId } = await render(<AuthScreen />);
    await fireEvent.press(getByTestId('auth-tab-signup'));

    expect(
      getByText(
        'E-posta adresiniz ve şifrenizle hesap oluşturup hemen giriş yapabilirsiniz.'
      )
    ).toBeTruthy();

    await fireEvent.changeText(
      getByTestId('auth-email-input'),
      'demo@gearlog.example'
    );
    await fireEvent.changeText(getByTestId('auth-password-input'), 'Test1234');
    await fireEvent.changeText(
      getByTestId('auth-confirm-password-input'),
      'Test1234'
    );
    await fireEvent.press(getByTestId('auth-submit-button'));

    expect(mockSignUp).toHaveBeenCalledWith('demo@gearlog.example', 'Test1234');
    expect(queryByTestId('auth-info-box')).toBeNull();
  });

  test('shows accurate fallback notice when signup succeeds without an immediate session', async () => {
    mockSignUp.mockResolvedValue({ error: null, needsEmailConfirmation: true });

    const { getByTestId, getByText } = await render(<AuthScreen />);
    await fireEvent.press(getByTestId('auth-tab-signup'));

    await fireEvent.changeText(
      getByTestId('auth-email-input'),
      'verify@gearlog.example'
    );
    await fireEvent.changeText(getByTestId('auth-password-input'), 'Test1234');
    await fireEvent.changeText(
      getByTestId('auth-confirm-password-input'),
      'Test1234'
    );
    await fireEvent.press(getByTestId('auth-submit-button'));

    expect(getByTestId('auth-info-box')).toBeTruthy();
    expect(
      getByText(/Hesabınız oluşturuldu ancak oturum otomatik açılmadı\./)
    ).toBeTruthy();
  });
});
