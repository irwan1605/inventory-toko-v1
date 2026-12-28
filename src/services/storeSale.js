import { stageImei } from "./imeiStock";
import { legacyHistory } from "./storeHistory";
import { get, push, ref, runTransaction, update } from "firebase/database";
import { buildFinalNonImeiStock } from "../features/FiturPenjualan/nonImeiStock/buildFinalNonImeiStock";
import { buildFinalImeiOwnerTracker } from "../utils/stock/stockTransactionOrder";

const norm = value => String(value || "").trim().toUpperCase();

function validateAvailability(rows, sale) {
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
export async function commitStoreSale(db, sale) {
  if (!sale.tokoId || !sale.toko || !norm(sale.invoice) || !sale.items?.length)
    throw new Error("Faktur, toko dan barang wajib lengkap.");
  const ledger = ref(db,"toko/"+sale.tokoId+"/transaksi");
  const id = push(ledger).key;
  const createdAt = Date.now();
  const total = sale.items.reduce((sum,item)=>sum+item.qty*item.hargaAktif,0);
  if (!Number.isFinite(total) || total <= 0 || Number(sale.payment?.grandTotal) !== total)
    throw new Error("Total pembayaran tidak sesuai dengan barang.");
  const invoice = {...sale,id,trxKey:id,createdAt,NAMA_TOKO:sale.toko,statusPembayaran:"OK"};
  const writes = {[id]:invoice};
  const mirror = {};
  for (const item of sale.items) {
    const codes = item.imeiList?.length ? item.imeiList : [""];
    for (const code of codes) {
      const imei = norm(code);
      const qty = imei ? 1 : item.qty;
      const key = push(ledger).key;
      writes[key] = {
        saleId:id, createdAt, TANGGAL_TRANSAKSI:sale.tanggal, NO_INVOICE:sale.invoice,
        NAMA_TOKO:sale.toko, NAMA_BRAND:item.namaBrand, NAMA_BARANG:item.namaBarang,
        KATEGORI_BRAND:item.kategoriBarang || "", QTY:qty, IMEI:imei,
        HARGA_UNIT:item.hargaAktif, TOTAL:item.hargaAktif*qty,
        PAYMENT_METODE:"PENJUALAN", STATUS:"Approved"
      };
      if (imei) {
        stageImei(mirror, {imei, toko:sale.toko, brand:item.namaBrand, barang:item.namaBarang,
          action:"PENJUALAN", invoice:sale.invoice, refund:false, time:createdAt});
        const unit = (await get(ref(db,"inventory/"+sale.toko+"/"+imei))).val();
        if (unit?.TRANSFER_ID || unit?.LOCK_TRANSFER || unit?.STATUS === "RESERVED")
          throw new Error("IMEI sedang ditransfer: "+imei);
        mirror["imei_refund_lock/"+imei]=null;
        mirror["imeiAuditLog/"+key]={imei,aksi:"SALE",toko:sale.toko,tokoId:sale.tokoId,invoice:sale.invoice,user:sale.createdBy || "",time:createdAt};
      }
    }
  }
  // Retry with the latest store ledger if another cashier commits concurrently.
  const legacy = await legacyHistory(db, sale.tokoId, sale.toko);
  if (!(await get(ledger)).exists() && !Object.keys(legacy).length) throw new Error("Stok toko belum tersedia.");
  let reason;
  const result = await runTransaction(ledger, current => {
    if (!current && !Object.keys(legacy).length) return null; // Firebase retries a cold local snapshot against the server.
    try {
      validateAvailability(Object.values({...legacy, ...current}),sale);
      return {...current,...writes};
    } catch (err) { reason=err; return undefined; }
  },{applyLocally:false});
  if (!result.committed || !result.snapshot.hasChild(id))
    throw reason || new Error("Stok berubah. Periksa kembali transaksi.");
  // Never ask the cashier to submit again after the ledger has committed.
  if (Object.keys(mirror).length) {
    try { await update(ref(db),mirror); }
    catch { return {id,detailPending:true}; }
  }
  return {id,detailPending:false};
}
