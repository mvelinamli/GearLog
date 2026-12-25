import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  DOCUMENT_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
} from '../constants/maintenance';
import {
  FuelLog,
  MaintenanceRecord,
  Vehicle,
  VehicleDocument,
} from '../types/models';
import { formatCurrencyTR, formatDateTR, formatKmTR } from '../utils/formatters';
import { computeVehicleFuelSummary } from '../utils/fuelStats';

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildVehicleServiceHistoryHtml(params: {
  vehicle: Vehicle;
  records: MaintenanceRecord[];
  documents?: VehicleDocument[];
  fuelLogs?: FuelLog[];
  generatedAtIso?: string;
}): string {
  const { vehicle, records, documents = [], fuelLogs = [] } = params;
  const totalMaintenance = records.reduce((s, r) => s + (Number(r.cost) || 0), 0);
  const fuelSummary = computeVehicleFuelSummary(vehicle.id, fuelLogs);
  const generatedLabel = formatDateTR(
    (params.generatedAtIso ?? new Date().toISOString()).slice(0, 10)
  );

  const recordRows =
    records.length === 0
      ? '<tr><td colspan="6" style="text-align:center;color:#64748b;">Seçili bakım kaydı yok.</td></tr>'
      : records
          .map(
            (r) => `
          <tr>
            <td>${escapeHtml(formatDateTR(r.maintenance_date))}</td>
            <td><strong>${escapeHtml(r.maintenance_type)}</strong>${
              r.provider ? `<br/><span class="muted">${escapeHtml(r.provider)}</span>` : ''
            }</td>
            <td>${escapeHtml(formatKmTR(r.mileage_at_service))}</td>
            <td>${escapeHtml(r.parts ?? '—')}</td>
            <td>${escapeHtml(r.notes ?? '—')}</td>
            <td style="text-align:right;font-weight:700;">${escapeHtml(formatCurrencyTR(r.cost))}</td>
          </tr>`
          )
          .join('');

  const docRows =
    documents.length > 0
      ? `
      <h2>Belgeler ve Poliçeler</h2>
      <table>
        <thead>
          <tr>
            <th>Tür</th>
            <th>Başlık</th>
            <th>Kurum / Poliçe</th>
            <th>Bitiş Tarihi</th>
          </tr>
        </thead>
        <tbody>
          ${documents
            .map(
              (d) => `
            <tr>
              <td>${escapeHtml(DOCUMENT_TYPE_LABELS[d.doc_type])}</td>
              <td>${escapeHtml(d.title)}</td>
              <td>${escapeHtml([d.provider, d.policy_number].filter(Boolean).join(' • ') || '—')}</td>
              <td>${escapeHtml(formatDateTR(d.expiry_date))}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #0f172a; padding: 24px; font-size: 12px; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
  .brand { font-size: 20px; font-weight: 800; color: #0f172a; }
  .sub { color: #475569; font-size: 11px; margin-top: 2px; }
  .summary { display: flex; gap: 12px; margin-bottom: 18px; }
  .card { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
  .card-label { font-size: 10px; color: #64748b; text-transform: uppercase; }
  .card-val { font-size: 14px; font-weight: 700; margin-top: 4px; }
  h2 { font-size: 14px; margin: 18px 0 8px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th, td { border: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; font-size: 11px; }
  .muted { color: #64748b; font-size: 10px; }
  .footer { margin-top: 24px; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">GearLog Dijital Servis Geçmişi</div>
      <div class="sub">${escapeHtml(VEHICLE_TYPE_LABELS[vehicle.vehicle_type])} • ${escapeHtml(vehicle.make)} ${escapeHtml(vehicle.model)}${vehicle.year ? ` (${vehicle.year})` : ''}${vehicle.plate ? ` • ${escapeHtml(vehicle.plate)}` : ''}</div>
    </div>
    <div class="sub">Oluşturma Tarihi: ${escapeHtml(generatedLabel)}</div>
  </div>

  <div class="summary">
    <div class="card">
      <div class="card-label">Güncel Kilometre</div>
      <div class="card-val">${escapeHtml(formatKmTR(vehicle.mileage))}</div>
    </div>
    <div class="card">
      <div class="card-label">Seçili Bakım Toplamı</div>
      <div class="card-val">${escapeHtml(formatCurrencyTR(totalMaintenance))} (${records.length} kayıt)</div>
    </div>
    <div class="card">
      <div class="card-label">Ortalama Yakıt Tüketimi</div>
      <div class="card-val">${
        fuelSummary.averageLitersPer100Km !== null
          ? `${fuelSummary.averageLitersPer100Km} L/100km`
          : 'Veri yok'
      }</div>
    </div>
  </div>

  <h2>Bakım Kayıtları</h2>
  <table>
    <thead>
      <tr>
        <th>Tarih</th>
        <th>İşlem / Servis</th>
        <th>KM</th>
        <th>Parçalar</th>
        <th>Notlar</th>
        <th style="text-align:right;">Tutar</th>
      </tr>
    </thead>
    <tbody>
      ${recordRows}
    </tbody>
  </table>

  ${docRows}

  <div class="footer">
    Bu belge GearLog uygulaması tarafından kullanıcı talebiyle cihazda oluşturulmuştur.
  </div>
</body>
</html>`;
}

/**
 * Generates a PDF file locally and opens the native share sheet only on explicit user action.
 */
export async function exportAndShareServiceHistoryPdf(params: {
  vehicle: Vehicle;
  records: MaintenanceRecord[];
  documents?: VehicleDocument[];
  fuelLogs?: FuelLog[];
}): Promise<string> {
  const html = buildVehicleServiceHistoryHtml(params);
  const { uri } = await Print.printToFileAsync({ html });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Bu cihazda PDF paylaşım özelliği desteklenmiyor.');
  }

  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `${params.vehicle.make} ${params.vehicle.model} Servis Geçmişi`,
    UTI: 'com.adobe.pdf',
  });

  return uri;
}
