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
  const laciKasbonRepayments = Number(summary?.laciKasbonRepayments) || 0;
  const laciOtherIncomes = Number(summary?.laciOtherIncomes) || 0;
  const laciTransferDelta = Number(summary?.laciTransferDelta) || 0;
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
    ...(laciKasbonRepayments > 0
      ? [`• Pelunasan Kasbon ke Laci: +${formatRupiah(laciKasbonRepayments)}`]
      : []),
    ...(laciOtherIncomes > 0
      ? [`• Pemasukan Lain ke Laci: +${formatRupiah(laciOtherIncomes)}`]
      : []),
    ...(laciTransferDelta !== 0
      ? [
          `• Pindah Saldo Laci/Bank: ${laciTransferDelta >= 0 ? '+' : '-'}${formatRupiah(Math.abs(laciTransferDelta))}`,
        ]
      : []),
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
export function buildWhatsAppUrl(reportText, phone = '') {
  const cleanDigits = String(phone || '').replace(/\D/g, '');
  let normalizedPhone = cleanDigits;
  if (normalizedPhone.startsWith('0')) {
    normalizedPhone = `62${normalizedPhone.slice(1)}`;
  }
  const base = normalizedPhone ? `https://wa.me/${normalizedPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(reportText)}`;
}

/**
 * Menyusun teks Slip Gaji karyawan dalam Bahasa Indonesia sehari-hari untuk dikirim via WhatsApp.
 */
export function buildWhatsAppPayslip(payroll) {
  if (!payroll) return '';
  const sourceLabel =
    payroll.source === 'transfer' ? 'Transfer / Rekening' : 'Tunai (Uang Laci)';

  const lines = [
    '*SLIP GAJI WARUNG ABBAJON*',
    `Nama: ${payroll.employee_name}`,
    `Periode: ${payroll.period_start} s/d ${payroll.period_end}`,
    '--------------------------------',
    `• Hari Masuk: ${payroll.days_present} hari` +
      (payroll.days_half > 0 ? ` + ${payroll.days_half} setengah hari` : ''),
    `• Gaji + Uang Makan: ${formatRupiah(payroll.gross_salary)}`,
  ];

  if (Number(payroll.bonus) > 0) {
    lines.push(`• Bonus / Lembur: +${formatRupiah(payroll.bonus)}`);
  }
  if (Number(payroll.kasbon_deduction) > 0) {
    lines.push(`• Potong Kasbon: -${formatRupiah(payroll.kasbon_deduction)}`);
  }

  lines.push(
    '--------------------------------',
    `*Total Diterima:* ${formatRupiah(payroll.net_salary)}`,
    `Cara Bayar: ${sourceLabel}`
  );

  if (payroll.notes) {
    lines.push(`Catatan: ${payroll.notes}`);
  }

  lines.push('', '_Terima kasih atas kerja kerasnya di Warung Abbajon!_');
  return lines.join('\n');
}

/**
 * Menyusun teks Struk Pembelian rapi untuk dikirim via WhatsApp ke pembeli.
 */
export function buildWhatsAppCustomerReceipt(tx) {
  if (!tx) return '';
  const tanggal = formatTanggalHariIni(new Date(tx.created_at || Date.now()));
  const orderLabel =
    tx.order_type === 'takeaway' ? 'Bungkus' : 'Makan di Tempat';
  const payLabel =
    tx.payment_method === 'qris'
      ? 'QRIS'
      : tx.payment_method === 'ojol'
        ? 'Ojol'
        : 'Tunai';

  const lines = [
    '*STRUK WARUNG MIE AYAM & BAKSO ABBAJON*',
    `${tanggal}`,
    `Tipe: ${orderLabel} • Bayar: ${payLabel}`,
    '--------------------------------',
  ];

  for (const item of tx.items || []) {
    const toppings = Array.isArray(item.toppings) ? item.toppings : [];
    const toppingText =
      toppings.length > 0
        ? ` (+ ${toppings
            .map((t) => (t.qty > 1 ? `${t.name} ×${t.qty}` : t.name))
            .join(', ')})`
        : '';
    lines.push(
      `${item.qty}× ${item.menu_name}${toppingText} — ${formatRupiah(item.subtotal)}`
    );
  }

  if (Number(tx.takeaway_fee) > 0) {
    lines.push(`Biaya Bungkus — ${formatRupiah(tx.takeaway_fee)}`);
  }

  lines.push('--------------------------------');
  lines.push(`*Total:* ${formatRupiah(tx.total_amount)}`);

  if (tx.payment_method === 'cash') {
    lines.push(`Bayar: ${formatRupiah(tx.cash_received)}`);
    lines.push(`Kembalian: ${formatRupiah(tx.change_amount)}`);
  }

  lines.push('', '_Terima kasih sudah mampir di Warung Abbajon!_');
  return lines.join('\n');
}
