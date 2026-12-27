const normalize = (value) => String(value || "").trim().toUpperCase();

export const getSalesInvoice = (row = {}) =>
  String(row.invoice || row.NO_INVOICE || row.noInvoice || "").trim();

export const isReportableSale = (row = {}) => {
  const invoice = getSalesInvoice(row);
  if (!invoice || !Array.isArray(row.items) || row.items.length === 0) {
    return false;
  }

  const method = normalize(row.PAYMENT_METODE || row.paymentMetode);
  const status = normalize(row.STATUS || row.status || row.statusPembayaran);

  if (["REFUND", "RETUR", "RETURN", "TRANSFER_MASUK", "TRANSFER_KELUAR",
    "TRANSFER_REJECT", "REJECT"].includes(method)) return false;
  if (["REFUND", "REFUND_DELETED", "RETUR", "RETURN", "REJECT", "REJEK",
    "DITOLAK", "VOID", "VOIDED", "BATAL", "CANCELLED"].includes(status)) {
    return false;
  }

  return !(
    row.deleted === true ||
    row.deletedFromPenjualan === true ||
    row.HIDE_FROM_PENJUALAN === true ||
    row.HIDE_FROM_TABLE === true ||
    row.refundProcessed === true ||
    row.refundLocked === true
  );
};

// IS_REFUND / IS_RETUR sengaja tidak dipakai sebagai filter: pada transaksi
// penjualan ulang, flag tersebut dapat berarti asal stok, bukan event refund.
export const selectReportableSales = (rows = []) => {
  const invoiceMap = new Map();

  rows.forEach((source) => {
    // Approved StoreWorkspace sales are single rows. POS stock movements have a saleId.
    const staffSale = source?.createdBy && !source.saleId && !source.items &&
      normalize(source.PAYMENT_METODE)==="PENJUALAN" && normalize(source.STATUS)==="APPROVED" &&
      source.NO_INVOICE && source.NAMA_BARANG && source.QTY>0 && source.HARGA_UNIT>0;
    const row = staffSale ? {
      ...source, invoice:source.NO_INVOICE, toko:source.NAMA_TOKO, tanggal:source.TANGGAL_TRANSAKSI,
      payment:{grandTotal:Number(source.QTY)*Number(source.HARGA_UNIT)},
      items:[{namaBarang:source.NAMA_BARANG,namaBrand:source.NAMA_BRAND || "",
        qty:Number(source.QTY),hargaAktif:Number(source.HARGA_UNIT)}]
    } : source;
    if (!row || !isReportableSale(row)) return;
    const invoice = JSON.stringify([normalize(row.toko || row.NAMA_TOKO || row.tokoId), normalize(getSalesInvoice(row))]);
    const previous = invoiceMap.get(invoice);
    const currentTime = Number(row.createdAt || row.CREATED_AT || 0);
    const previousTime = Number(previous?.createdAt || previous?.CREATED_AT || 0);
    if (!previous || currentTime >= previousTime) invoiceMap.set(invoice, row);
  });

  return [...invoiceMap.values()].sort(
    (a, b) =>
      Number(b.createdAt || b.CREATED_AT || 0) -
      Number(a.createdAt || a.CREATED_AT || 0)
  );
};
