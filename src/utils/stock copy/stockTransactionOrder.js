const normalize = (value) => String(value || "").trim().toUpperCase();

const STOCK_METHODS = new Set([
  "PEMBELIAN", "PENJUALAN", "REFUND", "RETUR", "REJECT",
  "TRANSFER_MASUK", "TRANSFER_KELUAR", "TRANSFER_REJECT", "STOK OPNAME",
  "VOID OPNAME",
]);

const resolveMethod = (row = {}) => {
  const status = normalize(row.STATUS || row.status || row.statusPembayaran);
  if (["REJECT", "REJEK", "DITOLAK"].includes(status)) return "REJECT";
  if (["REFUND", "REFUND_DELETED"].includes(status)) return "REFUND";
  if (["RETUR", "RETURN"].includes(status)) return "RETUR";
  if (["VOID", "VOIDED", "BATAL", "CANCELLED"].includes(status)) return "";
  const explicit = normalize(row.PAYMENT_METODE || row.paymentMetode);
  if (STOCK_METHODS.has(explicit)) return explicit;
  if (Array.isArray(row.items) && (row.invoice || row.NO_INVOICE)) {
    return "PENJUALAN";
  }
  return explicit;
};

const expandImeiTransactions = (rows = [], normalizeImei) =>
  rows.flatMap((row) => {
    const result = [];
    const seen = new Set();
    const add = (value, item = {}) => {
      const imei = normalizeImei(value);
      if (!imei || seen.has(imei) || ["NONIMEI", "NON-IMEI", "-"].includes(imei)) return;
      seen.add(imei);
      result.push({
        ...row,
        IMEI: imei,
        PAYMENT_METODE: resolveMethod(row),
        NAMA_BRAND: item.namaBrand || item.NAMA_BRAND || row.NAMA_BRAND,
        NAMA_BARANG: item.namaBarang || item.NAMA_BARANG || row.NAMA_BARANG,
        KATEGORI_BRAND:
          item.kategoriBarang || item.KATEGORI_BRAND || row.KATEGORI_BRAND,
        NAMA_TOKO: row.NAMA_TOKO || row.toko || row.TOKO,
      });
    };

    add(row.IMEI || row.imei);
    (row.items || []).forEach((item) => {
      (item.imeiList || item.imeis || []).forEach((imei) => add(imei, item));
      add(item.IMEI || item.imei, item);
    });
    return result;
  });

const eventTime = (row = {}) => {
  const raw =
    row.CREATED_AT || row.createdAt || row.APPROVED_AT || row.approvedAt ||
    row.TANGGAL_TRANSAKSI || 0;
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

// Approve menulis KELUAR dan MASUK pada milidetik yang sama. MASUK harus
// diproses terakhir agar toko tujuan menjadi owner final secara deterministik.
const eventPriority = (row = {}) => {
  const method = normalize(row.PAYMENT_METODE);
  if (method === "TRANSFER_KELUAR") return 10;
  if (method === "TRANSFER_MASUK") return 20;
  return 30;
};

export const sortStockTransactions = (rows = []) =>
  [...rows].sort((a, b) => {
    const byTime = eventTime(a) - eventTime(b);
    if (byTime !== 0) return byTime;
    const byEvent = eventPriority(a) - eventPriority(b);
    if (byEvent !== 0) return byEvent;
    return String(a.id || a.trxKey || "").localeCompare(
      String(b.id || b.trxKey || "")
    );
  });

export const buildFinalImeiOwnerTracker = (rows = [], normalizeImei) => {
  const owners = {};

  sortStockTransactions(expandImeiTransactions(rows, normalizeImei)).forEach((row) => {
    if (!row?.IMEI) return;
    const status = normalize(row.STATUS || row.status);
    const method = resolveMethod(row);
    const modernSale = method === "PENJUALAN" && Array.isArray(row.items);
    if (
      !modernSale &&
      !["APPROVED", "APPROVE", "REFUND", "REJECT", "REJEK", "DITOLAK"].includes(status)
    ) return;
    const imei = normalizeImei(row.IMEI);
    if (!imei) return;

    if (["PEMBELIAN", "TRANSFER_MASUK", "REFUND", "RETUR", "REJECT",
      "TRANSFER_REJECT", "VOID OPNAME"].includes(method)) {
      owners[imei] = {
        toko: row.OWNER_AKHIR || row.CURRENT_OWNER || row.NAMA_TOKO ||
          row.ke || row.tokoTujuan || "-",
        active: true,
        metode: method,
        transferId: row.TRANSFER_ID || "",
      };
      return;
    }

    if (method === "TRANSFER_KELUAR") {
      owners[imei] = {
        toko: row.OWNER_AKHIR || row.CURRENT_OWNER || row.TOKO_TUJUAN ||
          row.TOKO_PENERIMA || row.tokoPenerima || row.tokoTujuan || row.ke ||
          row.NAMA_TOKO || "-",
        active: true,
        metode: method,
        transferId: row.TRANSFER_ID || "",
      };
      return;
    }

    if (["PENJUALAN", "STOK OPNAME"].includes(method)) {
      owners[imei] = {
        toko: row.NAMA_TOKO || "-",
        active: false,
        metode: method,
      };
    }
  });

  return owners;
};

export const buildTransferImeiInventory = (rows = [], normalizeImei) => {
  const details = {};
  const sorted = sortStockTransactions(
    expandImeiTransactions(rows, normalizeImei)
  );

  sorted.forEach((row) => {
    if (!row?.IMEI) return;
    const imei = normalizeImei(row.IMEI);
    if (!imei) return;
    const previous = details[imei] || {};
    details[imei] = {
      ...previous,
      imei,
      namaBrand: row.NAMA_BRAND || previous.namaBrand || "",
      namaBarang: row.NAMA_BARANG || previous.namaBarang || "",
      kategori:
        row.KATEGORI_BRAND || row.kategori || row.kategoriBarang ||
        previous.kategori || "",
      UPDATED_AT:
        row.UPDATED_AT || row.updatedAt || row.CREATED_AT || row.createdAt ||
        previous.UPDATED_AT || 0,
      CAN_TRANSFER: row.CAN_TRANSFER ?? previous.CAN_TRANSFER,
      CAN_SELL: row.CAN_SELL ?? previous.CAN_SELL,
      SUMBER_STOCK: row.SUMBER_STOCK || previous.SUMBER_STOCK,
      IS_REFUND: row.IS_REFUND ?? previous.IS_REFUND,
      IS_RETUR: row.IS_RETUR ?? previous.IS_RETUR,
    };
  });

  const owners = buildFinalImeiOwnerTracker(sorted, normalizeImei);
  return Object.entries(owners).map(([imei, owner]) => ({
    ...(details[imei] || {}),
    imei,
    toko: owner.toko,
    status: owner.active ? "AVAILABLE" : "SOLD",
    lastAction: owner.metode,
    transferId: owner.transferId,
  }));
};
