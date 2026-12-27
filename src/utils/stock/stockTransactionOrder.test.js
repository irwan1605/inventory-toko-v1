import {
  buildFinalImeiOwnerTracker,
  buildTransferImeiInventory,
} from "./stockTransactionOrder";

const normalizeImei = (value) => String(value || "").trim().toUpperCase();

test("approved transfer chain keeps only the latest destination as owner", () => {
  const transactions = [
    { id: "ab-in", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_MASUK", NAMA_TOKO: "B", OWNER_AKHIR: "B", CREATED_AT: 100 },
    { id: "ab-out", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_KELUAR", NAMA_TOKO: "A", OWNER_AKHIR: "B", CREATED_AT: 100 },
    { id: "bc-in", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_MASUK", NAMA_TOKO: "C", OWNER_AKHIR: "C", CREATED_AT: 200 },
    { id: "bc-out", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_KELUAR", NAMA_TOKO: "B", OWNER_AKHIR: "C", CREATED_AT: 200 },
  ];

  expect(buildFinalImeiOwnerTracker(transactions, normalizeImei)["123"]).toMatchObject({
    toko: "C",
    active: true,
    metode: "TRANSFER_MASUK",
  });
});

test("a sale after repeated transfers makes the IMEI inactive", () => {
  const transactions = [
    { id: "transfer-out", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_KELUAR", OWNER_AKHIR: "B", CREATED_AT: 100 },
    { id: "transfer-in", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "TRANSFER_MASUK", NAMA_TOKO: "B", CREATED_AT: 100 },
    { id: "sale", IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "PENJUALAN", NAMA_TOKO: "B", CREATED_AT: 200 },
  ];

  expect(buildFinalImeiOwnerTracker(transactions, normalizeImei)["123"].active).toBe(false);
});

test("sold IMEI stays blocked until an approved reject restores it", () => {
  const purchase = { IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "PEMBELIAN", NAMA_TOKO: "A", CREATED_AT: 1 };
  const sale = { IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "PENJUALAN", NAMA_TOKO: "A", CREATED_AT: 2 };
  const sold = buildTransferImeiInventory([purchase, sale], normalizeImei)[0];
  expect(sold).toMatchObject({ status: "SOLD", toko: "A" });

  const reject = { IMEI: "123", STATUS: "Approved", PAYMENT_METODE: "REJECT", NAMA_TOKO: "A", CREATED_AT: 3 };
  const restored = buildTransferImeiInventory(
    [purchase, sale, reject],
    normalizeImei
  )[0];
  expect(restored).toMatchObject({ status: "AVAILABLE", toko: "A" });
});

test("IMEI inside TablePenjualan items is detected as sold", () => {
  const modernSale = {
    invoice: "INV-1",
    toko: "A",
    createdAt: 2,
    statusPembayaran: "LUNAS",
    payment: { metode: "CASH" },
    items: [
      {
        namaBrand: "BRAND",
        namaBarang: "BARANG",
        kategoriBarang: "HANDPHONE",
        imeiList: ["ABC-123"],
      },
    ],
  };

  expect(
    buildTransferImeiInventory([modernSale], normalizeImei)[0]
  ).toMatchObject({
    imei: "ABC-123",
    status: "SOLD",
    toko: "A",
    namaBarang: "BARANG",
  });
});
