/**
 * Format angka menjadi format Rupiah sehari-hari, misal: "Rp 12.000"
 */
export function formatRupiah(nominal = 0) {
  const angka = Number(nominal) || 0;
  const negatif = angka < 0;
  const absolut = Math.abs(Math.round(angka));
  const formatted = new Intl.NumberFormat('id-ID').format(absolut);
  return `${negatif ? '-Rp ' : 'Rp '}${formatted}`;
}

/**
 * Format tanggal hari ini dalam Bahasa Indonesia ringkas, misal: "Rabu, 30 Des 2026"
 */
export function formatTanggalHariIni(date = new Date()) {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Format waktu jam:menit dalam Bahasa Indonesia, misal: "12.45"
 */
export function formatJam(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
