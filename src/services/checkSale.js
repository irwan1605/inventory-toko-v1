import { buildFinalNonImeiStock } from "../features/FiturPenjualan/nonImeiStock/buildFinalNonImeiStock.js";
import { buildFinalImeiOwnerTracker } from "../utils/stock/stockTransactionOrder.js";
const norm = value => String(value || "").trim().toUpperCase();

export function validateAvailability(rows, sale) {
  if (rows.some(row => norm(row.invoice || row.NO_INVOICE) === norm(sale.invoice))) {
    throw new Error("Faktur ini sudah tersimpan. Periksa tabel penjualan.");
  }
  const stock = buildFinalNonImeiStock({transaksi:rows,toko:sale.toko});
  const owners = sale.items.some(item=>item.imeiList?.length) ? buildFinalImeiOwnerTracker(rows, norm) : {};
  const seen = new Set();
  for (const item of sale.items) {
    const sku = norm(item.namaBrand)+"|"+norm(item.namaBarang);
    if (!Number.isSafeInteger(item.qty) || item.qty <= 0 || !norm(item.namaBarang) ||
        !Number.isFinite(item.hargaAktif) || item.hargaAktif <= 0) {
      throw new Error("Periksa nama barang, jumlah dan harga.");
    }
    if (item.isImei || item.imeiList?.length) {
      if (item.imeiList?.length !== item.qty) throw new Error("Jumlah IMEI tidak sesuai.");
      for (const code of item.imeiList) {
        const imei = norm(code);
        const owner = owners[imei];
        if (!imei || /[.#$[\]\/]/.test(imei) || seen.has(imei) || !owner?.active ||
            owner.metode === "TRANSFER_KELUAR" || norm(owner.toko) !== norm(sale.toko)) {
          throw new Error("IMEI tidak tersedia di toko ini: " + imei);
        }
        seen.add(imei);
      }
    } else {
      if (!(stock[sku] >= item.qty)) throw new Error("Stok tidak cukup: "+item.namaBarang);
      stock[sku] -= item.qty;
    }
  }
}

// The invoice is the report record. Only its movement rows change the stock balance.
