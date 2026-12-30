import { formatRupiah, formatTanggalHariIni } from './format';

/**
 * Mengembalikan label status selisih laci yang mudah dipahami.
 */
export function getDrawerStatusMeta(discrepancy) {
  const selisih = Math.round(Number(discrepancy) || 0);
  if (selisih === 0) {
    return {
      type: 'klop',
      label: 'Klop',
      detail: 'Uang fisik di laci pas dengan catatan hari ini.',
    };
  }
  if (selisih > 0) {
    return {
      type: 'lebih',
      label: `Lebih ${formatRupiah(selisih)}`,
      detail: 'Uang fisik di laci lebih banyak dari hitungan catatan.',
    };
  }
  return {
    type: 'kurang',
    label: `Kurang ${formatRupiah(Math.abs(selisih))}`,
    detail: 'Uang fisik di laci lebih sedikit dari hitungan catatan.',
  };
}

/**
 * Menyusun teks ringkasan Tutup Warung yang rapi untuk dikirim ke WhatsApp Pemilik.
 */
export function buildWhatsAppClosingReport({
  date = new Date(),
  summary,
  openingCash = 0,
  expectedCash = 0,
  actualCash = null,
}) {
  const tanggal = formatTanggalHariIni(date);
  const totalSales = Number(summary?.totalSales) || 0;
  const cashSales = Number(summary?.cashSales) || 0;
  const qrisSales = Number(summary?.qrisSales) || 0;
  const ojolSales = Number(summary?.ojolSales) || 0;
  const totalExpenses = Number(summary?.totalExpenses) || 0;
  const laciExpenses = Number(summary?.laciExpenses) || 0;
  const transferExpenses = Number(summary?.transferExpenses) || 0;
  const priveExpenses = Number(summary?.priveExpenses) || 0;
  const kasbonExpenses = Number(summary?.kasbonExpenses) || 0;
  const netCash = Number(summary?.netCash) || 0;
  const txCount = Number(summary?.transactionCount) || 0;
  const voidedCount = Number(summary?.voidedCount) || 0;

  const hasActual = actualCash !== null && actualCash !== undefined;
  const discrepancy = hasActual ? actualCash - expectedCash : null;
  const statusLaciText = hasActual
    ? getDrawerStatusMeta(discrepancy).label
    : 'Belum diisi';

  const lines = [
    '*LAPORAN TUTUP WARUNG ABBAJON*',
    `Tanggal: ${tanggal}`,
    '--------------------------------',
    `*Total Omzet:* ${formatRupiah(totalSales)} (${txCount} transaksi)`,
    `• Tunai: ${formatRupiah(cashSales)}`,
    `• QRIS: ${formatRupiah(qrisSales)}`,
    `• Ojol: ${formatRupiah(ojolSales)}`,
    '',
    `*Total Belanja & Keluar:* ${formatRupiah(totalExpenses)}`,
    `• Dari Uang Laci: ${formatRupiah(laciExpenses)}`,
    `• Dari Transfer: ${formatRupiah(transferExpenses)}`,
    `• Ambil Pribadi (Prive): ${formatRupiah(priveExpenses)}`,
  ];

  if (kasbonExpenses > 0) {
    lines.push(`• Kasbon: ${formatRupiah(kasbonExpenses)}`);
  }

  lines.push(
    '',
    `*Perkiraan Uang Bersih:* ${formatRupiah(netCash)}`,
    '_(Omzet dikurangi pengeluaran warung di luar Prive)_',
    '--------------------------------',
    '*HITUNGAN UANG DI LACI*',
    `• Modal Awal Laci: ${formatRupiah(openingCash)}`,
    `• Seharusnya di Laci: ${formatRupiah(expectedCash)}`,
    `• Uang Fisik di Laci: ${hasActual ? formatRupiah(actualCash) : '-'}`,
    `*Status Laci:* ${statusLaciText}`
  );

  if (voidedCount > 0) {
    lines.push('', `_Catatan: Ada ${voidedCount} transaksi dibatalkan hari ini._`);
  }

  lines.push('', '_Dikirim dari Aplikasi Kasir Warung Abbajon_');

  return lines.join('\n');
}

/**
 * Membangun tautan wa.me siap buka untuk mengirim laporan ke WhatsApp.
 */
export function buildWhatsAppUrl(reportText) {
  return `https://wa.me/?text=${encodeURIComponent(reportText)}`;
}
