import { buildFinalNonImeiStock } from "../features/FiturPenjualan/nonImeiStock/buildFinalNonImeiStock";
import { buildTransferImeiInventory } from "./stock/stockTransactionOrder";

const norm = v => String(v || "").trim().toUpperCase();
const sku = (brand, name) => norm(brand) + "|" + norm(name);

export function saleCatalog(master, rows, store) {
  if (!store) return [];
  const quantities = buildFinalNonImeiStock({ transaksi: rows, toko: store });
  const codes = new Map();
  const products = new Map();
  function add(b) {
    const namaBrand = norm(b.brand || b.namaBrand || b.NAMA_BRAND);
    const namaBarang = String(b.namaBarang || b.NAMA_BARANG || "").trim();
    const kategoriBarang = norm(b.kategoriBarang || b.KATEGORI_BRAND || b.kategori);
    const key = sku(namaBrand, namaBarang);
    if (!namaBrand || !namaBarang || !kategoriBarang || products.has(key)) return;
    products.set(key, {namaBrand, namaBarang, kategoriBarang, harga: {
      srp: b.harga?.srp ?? b.hargaSRP ?? b.HARGA_SRP ?? 0,
      grosir: b.harga?.grosir ?? b.hargaGrosir ?? b.HARGA_GROSIR ?? 0,
      reseller: b.harga?.reseller ?? b.hargaReseller ?? b.HARGA_RESELLER ?? 0
    }});
  }
  master.forEach(add);
  rows.forEach(add);
  for (const unit of buildTransferImeiInventory(rows, norm)) {
    if (unit.status !== "AVAILABLE" || norm(unit.toko) !== norm(store) || unit.lastAction === "TRANSFER_KELUAR") continue;
    const key = sku(unit.namaBrand, unit.namaBarang);
    if (!codes.has(key)) codes.set(key, []);
    codes.get(key).push(unit.imei);
    add(unit);
  }
  const result = [];
  products.forEach((product,key) => {
    const imeis = codes.get(key) || [];
    const qty = ["MOTOR LISTRIK","HANDPHONE","SEPEDA LISTRIK"].includes(product.kategoriBarang)
      ? imeis.length : quantities[key] || 0;
    if (qty > 0) result.push({...product, qty, imeis});
  });
  return result.sort((a,b) => a.namaBarang.localeCompare(b.namaBarang));
}
