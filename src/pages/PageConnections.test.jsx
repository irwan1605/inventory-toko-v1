import StoreSales from "./Toko/CardPenjualanToko/CardPenjualanToko";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./Dashboard";
import DashboardToko from "./DashboardToko";
import FinanceReport from "./Reports/FinanceReport";
import InventoryReport from "./Reports/InventoryReport";
import SalesReport from "./Reports/SalesReport";
import Invoice from "./Invoice";
import { addPenjualan } from "../services/FirebaseService";
import { storeId } from "../data/TokoLabels";

jest.mock("html2canvas", () => jest.fn());
jest.mock("jspdf", () => jest.fn());
jest.mock("qrcode", () => ({ toDataURL: async () => "data:," }));
jest.mock("../lib/firebaseClient", () => ({ db: {} }));
jest.mock("firebase/database", () => ({
  get: async () => ({exists:()=>false,val:()=>null,forEach:()=>{}}),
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

test("slug, id, dan nama toko merujuk ke toko yang sama", () => {
  expect(storeId("gas-alam")).toBe(3);
  expect(storeId("GAS ALAM")).toBe(3);
  expect(storeId("3")).toBe(3);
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

test("dashboard pusat menghubungkan semua toko dan pintasan laporan",()=>{
  render(<MemoryRouter><Dashboard/></MemoryRouter>);
  const links=screen.getAllByRole("link").map(a=>a.getAttribute("href"));
  expect(links.filter(path=>path.startsWith("/toko/"))).toEqual(
    Array.from({length:12},(_,i)=>"/toko/"+(i+1)+"/penjualan")
  );
  expect(links).toEqual(expect.arrayContaining(["/inventory-report","/sales-report","/master-pembelian","/laporan-summary-transfer","/laporan-summary-pembelian","/transfer-barang","/stok-opname"]));
});

test("kartu penjualan dashboard Cibinong mengarah ke toko 2",()=>{
  render(<MemoryRouter initialEntries={["/toko/2"]}><Routes>
    <Route path="/toko/:id" element={<DashboardToko tokoId={2} user={{role:"superadmin"}}/>}/>
    <Route path="/toko/:tokoId/penjualan" element={<StoreSales/>}/>
  </Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole("button",{name:/Input transaksi penjualan lengkap/i}));
  expect(screen.getByText("FORM PENJUALAN")).toBeInTheDocument();
  const toko=screen.getByLabelText("Nama Toko");
  expect(toko).toHaveValue("store-2");
  expect(toko).toBeDisabled();
});
