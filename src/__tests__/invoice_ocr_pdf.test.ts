jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));
jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

import { executeWithSafeAttachmentCommit, validateSelectedImage } from '../services/imageService';
import { extractOdometerCandidates, recognizeOdometerLocally } from '../services/ocrService';
import { buildVehicleServiceHistoryHtml } from '../services/pdfService';

describe('Safe invoice upload rollback, local OCR fallback, and PDF export', () => {
  test('rolls back ONLY newly uploaded object if DB commit fails, preserving existing file', async () => {
    const deleted: string[] = [];
    await expect(
      executeWithSafeAttachmentCommit({
        existingPath: 'u1/v1/old-invoice.jpg',
        removeExisting: false,
        hasNewAttachment: true,
        uploadNew: async () => 'u1/v1/new-invoice.jpg',
        commitRecord: async () => {
          throw new Error('DB write failed');
        },
        deleteStorageObject: async (p) => {
          deleted.push(p);
        },
      })
    ).rejects.toThrow('DB write failed');

    expect(deleted).toEqual(['u1/v1/new-invoice.jpg']);
  });

  test('deletes replaced old invoice ONLY after confirmed DB commit', async () => {
    const deleted: string[] = [];
    const result = await executeWithSafeAttachmentCommit({
      existingPath: 'u1/v1/old-invoice.jpg',
      removeExisting: false,
      hasNewAttachment: true,
      uploadNew: async () => 'u1/v1/new-invoice.jpg',
      commitRecord: async (path) => {
        expect(deleted).toEqual([]); // Must NOT delete before DB commit!
        return { savedPath: path };
      },
      deleteStorageObject: async (p) => {
        deleted.push(p);
      },
    });

    expect(result.savedPath).toBe('u1/v1/new-invoice.jpg');
    expect(deleted).toEqual(['u1/v1/old-invoice.jpg']);
  });

  test('rejects unsupported image mime types', () => {
    expect(
      validateSelectedImage({ uri: 'file:///a.pdf', mimeType: 'application/pdf' })
    ).not.toBeNull();
    expect(
      validateSelectedImage({ uri: 'file:///a.jpg', mimeType: 'image/jpeg' })
    ).toBeNull();
  });

  test('extracts odometer candidates while ignoring dates, times, and trip decimals', () => {
    const text = '28.12.2026  14:35  TRIP 124.6  ODO 45.820 km  21C';
    const candidates = extractOdometerCandidates(text, 45000);
    expect(candidates[0]).toBe(45820);
    expect(candidates).not.toContain(2026);
  });

  test('falls back cleanly when native Apple Vision OCR module is unavailable', async () => {
    const res = await recognizeOdometerLocally('file:///tmp/odo.jpg', 45000);
    expect(res.supported).toBe(false);
    expect(res.candidates).toEqual([]);
    expect(res.reason).toContain('elle girebilirsiniz');
  });

  test('builds escaped Turkish HTML for digital service history PDF', () => {
    const html = buildVehicleServiceHistoryHtml({
      vehicle: {
        id: 'v1',
        user_id: 'u1',
        vehicle_type: 'motorcycle',
        make: 'Honda',
        model: 'CB650R',
        year: 2024,
        plate: '34 GL 650',
        mileage: 12000,
        notes: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      records: [
        {
          id: 'r1',
          user_id: 'u1',
          vehicle_id: 'v1',
          maintenance_date: '2026-12-20',
          maintenance_type: 'Yağ ve Filtre <Test>',
          cost: 2800,
          mileage_at_service: 12000,
          provider: 'Özel Servis',
          parts: 'Motul 7100',
          notes: null,
          next_service_date: null,
          next_service_km: null,
          invoice_path: null,
          created_at: '2026-12-20T10:00:00Z',
          updated_at: '2026-12-20T10:00:00Z',
        },
      ],
      generatedAtIso: '2026-12-25',
    });

    expect(html).toContain('GearLog Dijital Servis Geçmişi');
    expect(html).toContain('Honda CB650R');
    expect(html).toContain('Yağ ve Filtre &lt;Test&gt;');
    expect(html).toContain('Özel Servis');
  });
});
