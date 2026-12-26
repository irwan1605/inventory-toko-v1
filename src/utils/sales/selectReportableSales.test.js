import { selectReportableSales } from "./selectReportableSales";

const sale = (invoice, time, extra = {}) => ({
  invoice,
  createdAt: time,
  toko: "CITEUREUP",
  statusPembayaran: "LUNAS",
  items: [{ namaBarang: "AIMA BEAR ABU", qty: 1, imeiList: ["IMEI-1"] }],
  ...extra,
});

test("penjualan ulang barang refund tetap masuk laporan", () => {
  const rows = [
    { PAYMENT_METODE: "REFUND", STATUS: "APPROVED", IMEI: "IMEI-1" },
    { PAYMENT_METODE: "TRANSFER_MASUK", STATUS: "APPROVED", IMEI: "IMEI-1" },
    sale("INV-20261025-1866", 3, {
      IS_REFUND: true,
      SUMBER_STOCK: "REFUND",
    }),
  ];

  expect(selectReportableSales(rows)).toHaveLength(1);
  expect(selectReportableSales(rows)[0].invoice).toBe("INV-20261025-1866");
});

test("event transfer, reject, refund, dan invoice duplikat tidak menambah omzet", () => {
  const rows = [
    sale("INV-1", 1),
    sale("INV-1", 2),
    { invoice: "TF-1", items: [{}], PAYMENT_METODE: "TRANSFER_MASUK" },
    sale("INV-REJECT", 3, { STATUS: "REJECT" }),
    sale("INV-REFUND", 4, { statusPembayaran: "REFUND" }),
  ];

  const result = selectReportableSales(rows);
  expect(result).toHaveLength(1);
  expect(result[0].createdAt).toBe(2);
});
