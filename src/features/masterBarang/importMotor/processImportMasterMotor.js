import * as XLSX from "xlsx";
import { push, ref, runTransaction } from "firebase/database";
import { db } from "../../../firebase/FirebaseInit";

const clean = value => String(value ?? "").trim().replace(/\s+/g, " ");
const norm = value => clean(value).toUpperCase();
const header = value => norm(value).replace(/ +/g, "_");
const key = item => JSON.stringify([item.kategoriBarang, item.brand, item.namaBarang].map(norm));

function price(value, column, line) {
  const raw = clean(value).replace(/^Rp\.?\s*/i, "");
  const number = /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "") : raw;
  if (!/^\d+$/.test(number) || !Number.isSafeInteger(Number(number)) ||
      (column === "HARGA_SRP" && Number(number) === 0)) {
    throw new Error(`Baris ${line}, ${column} tidak valid. Gunakan angka rupiah.`);
  }
  return Number(number);
}

export function readBarang(buffer, kategori) {
  const book = XLSX.read(buffer, { type: "array" });
  const sheet = book.Sheets[header(kategori)] || book.Sheets[book.SheetNames[0]];
  if (!sheet || !sheet["!ref"] || !norm(kategori)) throw new Error("Sheet atau kategori kosong.");
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0, blankrows: true });
  const first = rows.findIndex(row => row.some(v => clean(v)));
  const columns = (rows[first] || []).map(header);
  for (const name of ["BRAND", "NAMA_BARANG", "HARGA_SRP", "HARGA_GROSIR", "HARGA_RESELLER"]) {
    if (columns.filter(c => c === name).length !== 1) throw new Error(`Periksa kolom ${name}. Harus ada tepat satu.`);
  }
  const items = new Map();
  rows.forEach((row, index) => {
    if (index <= first || !row.some(v => clean(v))) return;
    const line = index + 1;
    const field = name => row[columns.indexOf(name)];
    if (columns.includes("KATEGORI") && norm(field("KATEGORI")) !== norm(kategori)) {
      throw new Error(`Baris ${line}, kategori harus ${kategori}.`);
    }
    const brand = clean(field("BRAND"));
    const namaBarang = clean(field("NAMA_BARANG"));
    if (!brand || !namaBarang) throw new Error(`Baris ${line}, brand dan nama barang wajib diisi.`);
    const hargaSRP = price(field("HARGA_SRP"), "HARGA_SRP", line);
    const hargaGrosir = price(field("HARGA_GROSIR"), "HARGA_GROSIR", line);
    const hargaReseller = price(field("HARGA_RESELLER"), "HARGA_RESELLER", line);
    const item = { kategoriBarang: norm(kategori), brand, namaBarang, hargaSRP, hargaGrosir, hargaReseller,
      harga: { srp: hargaSRP, grosir: hargaGrosir, reseller: hargaReseller } };
    if (items.has(key(item))) throw new Error(`Baris ${line}, barang duplikat ${brand} – ${namaBarang}.`);
    items.set(key(item), item);
  });
  if (!items.size) throw new Error("Tidak ada barang untuk diimpor.");
  return [...items.values()];
}

export async function processImportMasterMotor({ file, kategori }) {
  const items = readBarang(await file.arrayBuffer(), kategori);
  const target = ref(db, "dataManagement/masterBarang");
  const ids = items.map(() => push(target).key);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  // Firebase dapat mengulangi transaksi bila pengguna lain mengubah master barang.
  const result = await runTransaction(target, current => {
    const next = { ...current };
    const byKey = new Map(Object.entries(next).map(([id, item]) => [key(item), id]));
    items.forEach((item, i) => {
      const id = byKey.get(key(item)) || ids[i];
      const old = next[id] || {};
      next[id] = {
        ...old, ...item, id, harga: { ...old.harga, ...item.harga },
        CREATED_AT: old.CREATED_AT || Date.parse(old.createdAt) || now,
        createdAt: old.createdAt || iso, UPDATED_AT: now, updatedAt: iso,
      };
    });
    return next;
  }, { applyLocally: false });
  if (!result.committed) throw new Error("Impor dibatalkan.");
  const added = ids.filter(id => result.snapshot.hasChild(id)).length;
  return { success: true, message: `${kategori} berhasil diimpor. ${added} barang baru, ${items.length - added} diperbarui.` };
}
