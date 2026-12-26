import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import DashboardToko from "./DashboardToko";
import FinanceReport from "./Reports/FinanceReport";
import InventoryReport from "./Reports/InventoryReport";
import SalesReport from "./Reports/SalesReport";
import Invoice from "./Invoice";
import { addPenjualan } from "../services/FirebaseService";
import { salesPath, storeId } from "../data/TokoLabels";

jest.mock("html2canvas", () => jest.fn());
jest.mock("jspdf", () => jest.fn());
jest.mock("qrcode", () => ({ toDataURL: async () => "data:," }));
jest.mock("../lib/firebaseClient", () => ({ db: {} }));
jest.mock("firebase/database", () => ({
  ref: (_, path) => path,
  onValue: (path, callback) => {
    const data = path === "masterToko" ? { "store-2": { nama: "CIBINONG" } } : null;
    callback({ val: () => data, exists: () => Boolean(data), forEach: () => {} });
    return jest.fn();
  },
}));
jest.mock("../services/FirebaseService", () => ({
  ...jest.requireActual("../services/FirebaseService"),
  addPenjualan: jest.fn().mockResolvedValue("invoice-key"),
}));

beforeEach(() => {
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  localStorage.setItem("user", JSON.stringify({ role: "superadmin" }));
});
afterEach(() => localStorage.clear());

test.each([Dashboard, DashboardToko, FinanceReport, InventoryReport, SalesReport])(
  "halaman %p dapat dibuka tanpa transaksi", Page => {
    const { container } = render(<MemoryRouter><Page tokoId={2} user={{ role: "superadmin" }} /></MemoryRouter>);
    expect(container.textContent.trim().length).toBeGreaterThan(0);
  }
);

test("slug, id, dan nama toko membuka penjualan yang sama", () => {
  expect(storeId("gas-alam")).toBe(3);
  expect(salesPath("GAS ALAM")).toBe("/toko/3/penjualan");
  expect(salesPath("3")).toBe("/toko/3/penjualan");
  expect(salesPath("semua")).toBe("/penjualan");
});

test("invoice ditulis ke ID Firebase milik toko pilihan", async () => {
  const alert = jest.spyOn(window, "alert").mockImplementation(() => {});
  const { container } = render(<Invoice />);
  fireEvent.change(screen.getByLabelText("Nama Toko"), { target: { value: "store-2" } });
  for (const [name, value] of [["NAMA_USER", "Demo"], ["HARGA_UNIT", "1000"]]) {
    fireEvent.change(container.querySelector('[name="' + name + '"]'), { target: { value } });
  }
  fireEvent.click(screen.getByText("Simpan Invoice"));
  await waitFor(() => expect(addPenjualan).toHaveBeenCalledWith("store-2", expect.objectContaining({ NAMA_TOKO: "CIBINONG" })));
  alert.mockRestore();
});
