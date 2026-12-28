import { stageImei } from "./imeiStock";
import { legacyHistory } from "./storeHistory";
import { get, onValue, push, ref, runTransaction, update } from "firebase/database";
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
export async function saveSaleLedger(db, sale) {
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
  const units = [];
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
        const unit = (await get(ref(db,"inventory/"+sale.toko+"/"+imei))).val();
        if (unit?.TRANSFER_ID || unit?.LOCK_TRANSFER || unit?.STATUS === "RESERVED")
          throw new Error("IMEI sedang ditransfer: "+imei);
        units.push(key);
      }
    }
  }
  if (units.length) invoice.pendingImei = units;
  // Retry with the latest store ledger if another cashier commits concurrently.
  const legacy = await legacyHistory(db, sale.tokoId, sale.toko);
  const hasLedger = (await get(ledger)).exists();
  if (!hasLedger && !Object.keys(legacy).length) throw new Error("Stok toko belum tersedia.");
  let reason;
  const result = await runTransaction(ledger, current => {
    // A cold transaction cache can be empty even after get(). Don't validate
    // legacy rows alone when the server also has movements under the store ID.
    if (!current && hasLedger) return null;
    try {
      validateAvailability(Object.values({...legacy, ...current}),sale);
      return {...current,...writes};
    } catch (err) { reason=err; return undefined; }
  },{applyLocally:false});
  if (!result.committed || !result.snapshot.hasChild(id))
    throw reason || new Error("Stok berubah. Periksa kembali transaksi.");
  return {id, rows:result.snapshot.val()};
}

// Use the committed movement keys as audit IDs. Finishing the same invoice twice
// must never add a movement, even when two tabs recover it at the same time.
async function finishSale(db, tokoId, id, rows) {
  const sale = rows[id];
  if (!sale?.pendingImei) return;
  const patch = {["toko/"+tokoId+"/transaksi/"+id+"/pendingImei"]:null};
  const owners = buildFinalImeiOwnerTracker(Object.values(rows),norm);
  for (const key of sale.pendingImei) {
    const movement = rows[key];
    if (typeof key !== "string" || !/^[-_a-zA-Z0-9]+$/.test(key) ||
        movement?.saleId !== id || !movement.IMEI || movement.PAYMENT_METODE !== "PENJUALAN" ||
        movement.STATUS !== "Approved" || movement.NO_INVOICE !== sale.invoice ||
        movement.NAMA_TOKO !== sale.toko)
      throw new Error("Periksa baris IMEI untuk faktur "+sale.invoice);
    const {IMEI:imei, NAMA_TOKO:toko, createdAt:time, NO_INVOICE:invoice} = movement;
    const owner = owners[imei];
    if (!sale.refundProcessed && !sale.deleted && owner?.metode === "PENJUALAN" &&
        norm(owner.toko) === norm(toko) && !Object.values(rows).some(r =>
          r.IMEI === imei && r.PAYMENT_METODE === "PENJUALAN" && r.createdAt > time)) {
      stageImei(patch,{imei,toko,brand:movement.NAMA_BRAND,barang:movement.NAMA_BARANG,
        action:"PENJUALAN",invoice,refund:false,time});
      patch["imei_refund_lock/"+imei]=null;
    }
    patch["imeiAuditLog/"+key]={imei,aksi:"SALE",toko,tokoId,invoice,user:sale.createdBy||"",time};
  }
  await update(ref(db),patch);
}

export async function commitStoreSale(db,sale) {
  const {id,rows}=await saveSaleLedger(db,sale);
  try {
    await finishSale(db,sale.tokoId,id,rows);
    return {id,detailPending:false};
  } catch {
    // The invoice already exists. Never ask the cashier to resubmit it.
    return {id,detailPending:true};
  }
}

export async function recoverStoreSales(db) {
  const stores=(await get(ref(db,"toko"))).val() || {};
  let count=0;
  for(const [tokoId,store] of Object.entries(stores)){
    const rows=store?.transaksi || {};
    for(const [id,sale] of Object.entries(rows)){
      if(!Array.isArray(sale?.pendingImei) || sale.id !== id || !sale.invoice ||
         String(sale.tokoId) !== tokoId || sale.PAYMENT_METODE) continue;
      await finishSale(db,tokoId,id,rows);
      count++;
    }
  }
  return count;
}

export function watchSaleRecovery(db) {
  let stopped = false;
  let retry;
  const sync = async () => {
    try {
      await recoverStoreSales(db);
    } catch {
      if (!stopped) retry = setTimeout(sync, 30000);
    }
  };
  const unsubscribe = onValue(ref(db, ".info/connected"), snapshot => {
    clearTimeout(retry);
    if (snapshot.val()) sync();
  });
  return () => {
    stopped = true;
    clearTimeout(retry);
    unsubscribe();
  };
}
