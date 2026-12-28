// Merge fields without overwriting pricing or unrelated product metadata.
export function stageImei(writes, {imei, toko, brand, barang, action, from, invoice, transferId, refund, time = Date.now()}) {
  const code = String(imei || "").trim().toUpperCase();
  const shop = String(toko || "").trim();
  if (!code || !shop || /[.#$[\]\/]/.test(code + shop + (from || "")) || code === "NON-IMEI")
    throw new Error("IMEI atau nama toko tidak valid");
  const sold = action === "PENJUALAN";
  const pending = action === "PENDING";
  const status = sold ? "SOLD" : pending ? "RESERVED" : "AVAILABLE";
  const fields = (path, values) => {
    for (const [key,value] of Object.entries(values))
      if (value !== undefined) writes[path+"/"+key] = value;
  };
  const common = {imei:code, namaBrand:brand, namaBarang:barang, toko:shop, NAMA_TOKO:shop,
    STATUS:status, status, STATUS_STOK:status, sold, LOCK_TRANSFER:pending,
    TRANSFER_ID:pending ? transferId : null, updatedAt:time, UPDATED_AT:time};
  fields("inventory/"+shop+"/"+code, common);
  fields("detail_stock/"+code, {...common, SOLD_BY:sold ? invoice : null,
    LAST_ACTION:action, PAYMENT_METODE:action, READY_RESALE:status === "AVAILABLE" && !!refund,
    IS_REFUND:refund, statusRefund:refund ? "READY_RESALE" : null});
  if (from && from !== shop) fields("inventory/"+from+"/"+code, {
    STATUS:"OUT", status:"OUT", STATUS_STOK:"OUT", LOCK_TRANSFER:false, TRANSFER_ID:null,
    updatedAt:time, UPDATED_AT:time
  });
  if (from || action === "REJECT") writes["imei_lock/"+code] = null;
}
