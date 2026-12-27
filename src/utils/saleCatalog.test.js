import { saleCatalog } from "./saleCatalog";
import { buildFinalNonImeiStock } from "./FungsiTransferBarang/buildFinalNonImeiStock";

const row = (method, at, extra = {}) => ({
  NAMA_TOKO: "PUSAT", NAMA_BRAND: "QA", NAMA_BARANG: "CASE", KATEGORI_BRAND: "ACCESSORIES",
  STATUS: "Approved", QTY: 1, PAYMENT_METODE: method, CREATED_AT: at, ...extra
});
const read = rows => saleCatalog([], rows, "PUSAT");
test("saldo penjualan dan transfer sama setelah keluar, refund, dan reject", () => {
  const rows = [row("PEMBELIAN",1,{QTY:2}), row("PENJUALAN",2), row("TRANSFER_KELUAR",3)];
  expect(read(rows)).toEqual([]);
  rows.push(row("REFUND",4,{STATUS:"REFUND",IMEI:"NON-IMEI"}),row("TRANSFER_REJECT",5),
    row("TRANSFER_MASUK",6,{NAMA_TOKO:"LAIN"}),row("TRANSFER_MASUK",7,{STATUS:"Pending"}));
  expect(read(rows)[0].qty).toBe(2);
  expect(buildFinalNonImeiStock({transaksi:rows,toko:"PUSAT",brand:"QA",barang:"CASE"})).toBe(2);
});
test("IMEI tersedia mengikuti pemilik terakhir dan tidak dihitung ganda", () => {
  const unit=(method,at,imei,extra={})=>row(method,at,{IMEI:imei,KATEGORI_BRAND:"HANDPHONE",...extra});
  const rows=[unit("PEMBELIAN",1,"111"),unit("TRANSFER_MASUK",2,"222"),unit("PENJUALAN",3,"111")];
  expect(read(rows)[0].imeis).toEqual(["222"]);
  rows.push(unit("REFUND",4,"111",{STATUS:"REFUND"}),unit("REJECT",5,"222"));
  expect(read(rows.reverse())[0].qty).toBe(2);
  rows.push(unit("TRANSFER_KELUAR",6,"111",{ke:"LAIN"}));
  expect(read(rows)[0].imeis).toEqual(["222"]);
});
