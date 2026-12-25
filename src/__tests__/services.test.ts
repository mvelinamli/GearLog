import { SupabaseClient } from '@supabase/supabase-js';
import {
  advanceVehicleMileage,
  correctVehicleMileage,
  createVehicle,
  deleteVehicle,
  listVehicles,
  updateVehicle,
} from '../services/vehiclesService';
import {
  createMaintenanceRecord,
  deleteMaintenanceRecord,
} from '../services/maintenanceService';
import {
  buildInvoiceStoragePath,
  getInvoiceSignedUrl,
  INVOICE_BUCKET,
  uploadInvoicePhoto,
} from '../services/storageService';

describe('Supabase service layer (mocked client, synthetic data)', () => {
  test('builds strict per-user private invoice storage path', () => {
    const path = buildInvoiceStoragePath('user-123', 'veh-456', 'jpg', 1700000000000);
    expect(path.startsWith('user-123/veh-456/fatura-1700000000000-')).toBe(true);
    expect(path.endsWith('.jpg')).toBe(true);
  });

  test('uploads invoice photo using base64 and creates signed URL', async () => {
    const uploadMock = jest.fn().mockResolvedValue({ error: null });
    const signedUrlMock = jest.fn().mockResolvedValue({
      data: { signedUrl: 'https://example.supabase.co/storage/v1/object/sign/invoices/test' },
      error: null,
    });

    const mockClient = {
      storage: {
        from: jest.fn().mockReturnValue({
          upload: uploadMock,
          createSignedUrl: signedUrlMock,
        }),
      },
    } as unknown as SupabaseClient;

    const uploadedPath = await uploadInvoicePhoto(mockClient, {
      userId: 'user-abc',
      vehicleId: 'veh-xyz',
      localUri: 'file:///tmp/synthetic-invoice.png',
      base64: 'iVBORw0KGgo=',
      mimeType: 'image/png',
    });

    expect(mockClient.storage.from).toHaveBeenCalledWith(INVOICE_BUCKET);
    expect(uploadedPath.startsWith('user-abc/veh-xyz/')).toBe(true);
    expect(uploadMock).toHaveBeenCalledTimes(1);

    const url = await getInvoiceSignedUrl(mockClient, uploadedPath, 1800);
    expect(url).toContain('https://example.supabase.co/');
    expect(signedUrlMock).toHaveBeenCalledWith(uploadedPath, 1800);
  });

  test('executes vehicle CRUD operations with ownership user_id', async () => {
    const syntheticVehicle = {
      id: 'veh-1',
      user_id: 'user-1',
      vehicle_type: 'car',
      make: 'Renault',
      model: 'Clio',
      year: 2020,
      plate: '34 ABC 999',
      mileage: 62000,
      notes: null,
      created_at: '2026-12-20T10:00:00Z',
      updated_at: '2026-12-20T10:00:00Z',
    };

    const singleMock = jest.fn().mockResolvedValue({ data: syntheticVehicle, error: null });
    const selectMock = jest.fn().mockReturnValue({
      order: jest.fn().mockResolvedValue({ data: [syntheticVehicle], error: null }),
      single: singleMock,
      maybeSingle: singleMock,
    });
    const eqMock = jest.fn().mockReturnValue({
      eq: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({ single: singleMock, maybeSingle: singleMock }),
        then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
      }),
    });

    const mockClient = {
      from: jest.fn().mockReturnValue({
        select: selectMock,
        insert: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ single: singleMock }) }),
        update: jest.fn().mockReturnValue({ eq: eqMock }),
        delete: jest.fn().mockReturnValue({ eq: eqMock }),
      }),
    } as unknown as SupabaseClient;

    const list = await listVehicles(mockClient);
    expect(list).toHaveLength(1);

    const created = await createVehicle(mockClient, 'user-1', {
      vehicle_type: 'car',
      make: 'Renault',
      model: 'Clio',
      plate: '34 abc 999',
      mileage: 62000,
    });
    expect(created.id).toBe('veh-1');

    const updated = await updateVehicle(mockClient, 'user-1', 'veh-1', {
      vehicle_type: 'car',
      make: 'Renault',
      model: 'Clio',
      mileage: 63000,
    });
    expect(updated.id).toBe('veh-1');

    await expect(deleteVehicle(mockClient, 'user-1', 'veh-1')).resolves.toBeUndefined();
  });

  test('creates and deletes maintenance record with invoice cleanup', async () => {
    const syntheticRecord = {
      id: 'rec-1',
      user_id: 'user-1',
      vehicle_id: 'veh-1',
      maintenance_date: '2026-12-25',
      maintenance_type: 'Lastik Değişimi',
      cost: 8400,
      mileage_at_service: 62500,
      notes: 'Kış lastiği',
      next_service_date: null,
      next_service_km: null,
      invoice_path: 'user-1/veh-1/fatura-1.jpg',
      created_at: '2026-12-25T10:00:00Z',
      updated_at: '2026-12-25T10:00:00Z',
    };

    const removeMock = jest.fn().mockResolvedValue({ error: null });
    const mockClient = {
      from: jest.fn().mockReturnValue({
        insert: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({ data: syntheticRecord, error: null }),
          }),
        }),
        delete: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      }),
      storage: {
        from: jest.fn().mockReturnValue({ remove: removeMock }),
      },
    } as unknown as SupabaseClient;

    const created = await createMaintenanceRecord(mockClient, 'user-1', {
      vehicle_id: 'veh-1',
      maintenance_date: '2026-12-25',
      maintenance_type: 'Lastik Değişimi',
      cost: 8400,
      mileage_at_service: 62500,
      invoice_path: 'user-1/veh-1/fatura-1.jpg',
    });
    expect(created.cost).toBe(8400);

    await deleteMaintenanceRecord(
      mockClient,
      'user-1',
      'rec-1',
      'user-1/veh-1/fatura-1.jpg'
    );
    expect(removeMock).toHaveBeenCalledWith(['user-1/veh-1/fatura-1.jpg']);
  });

  test('supports idempotent client_request_id retry and atomic mileage RPCs', async () => {
    const existingVehicle = {
      id: 'veh-idem',
      user_id: 'user-1',
      vehicle_type: 'car',
      make: 'Ford',
      model: 'Focus',
      year: 2021,
      plate: null,
      mileage: 30000,
      notes: null,
      version: 2,
      client_request_id: 'req-123',
      created_at: '2026-12-25T10:00:00Z',
      updated_at: '2026-12-25T10:00:00Z',
    };

    const rpcMock = jest.fn().mockResolvedValue({
      data: { ...existingVehicle, mileage: 31500, version: 3 },
      error: null,
    });

    const mockClient = {
      from: jest.fn().mockReturnValue({
        insert: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: '23505', message: 'duplicate key value' },
            }),
          }),
        }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: existingVehicle,
                error: null,
              }),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
        }),
      }),
      rpc: rpcMock,
    } as unknown as SupabaseClient;

    // Idempotent retry returns existing row on 23505
    const created = await createVehicle(mockClient, 'user-1', {
      vehicle_type: 'car',
      make: 'Ford',
      model: 'Focus',
      mileage: 30000,
      client_request_id: 'req-123',
    });
    expect(created.id).toBe('veh-idem');

    // Optimistic version mismatch raises VERSION_CONFLICT
    await expect(
      updateVehicle(mockClient, 'user-1', 'veh-idem', {
        vehicle_type: 'car',
        make: 'Ford',
        model: 'Focus',
        mileage: 30500,
        expected_version: 1,
      })
    ).rejects.toThrow('VERSION_CONFLICT');

    // Atomic monotonic mileage advance RPC
    const advanced = await advanceVehicleMileage(mockClient, 'veh-idem', 31500);
    expect(advanced.mileage).toBe(31500);
    expect(rpcMock).toHaveBeenCalledWith('advance_vehicle_mileage', {
      p_vehicle_id: 'veh-idem',
      p_candidate_mileage: 31500,
    });

    // Explicit mileage correction RPC
    await correctVehicleMileage(mockClient, 'veh-idem', 29000, 'Hatalı giriş', 2);
    expect(rpcMock).toHaveBeenCalledWith('correct_vehicle_mileage', {
      p_vehicle_id: 'veh-idem',
      p_new_mileage: 29000,
      p_reason: 'Hatalı giriş',
      p_expected_version: 2,
    });
  });
});
