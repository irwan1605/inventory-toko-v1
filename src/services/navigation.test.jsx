import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GlobalSearchProvider } from "../context/GlobalSearchContext";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import ProtectedRoute from "../components/ProtectedRoute";
import { listenPendingTransferRequestsCached } from "./FirebaseCache";
import { saveUserOnline, renameUsername, deleteUserOnline, listenUsers } from "./localAccounts";

jest.mock("./FirebaseService", () => ({
  listenPendingTransferRequests: jest.fn(),
}));
jest.mock("../lib/inventory", () => ({ auth: null }));

afterEach(() => localStorage.clear());

test.each([["spv_toko1", true], ["pic_toko2", false], ["spv_tokoInvalid", false]])(
  "akses supervisor untuk %s",
  (role, allowed) => {
    localStorage.setItem("user", JSON.stringify({ role }));
    render(<MemoryRouter>
      <ProtectedRoute allowedRoles={["spv_toko"]}><p>Halaman SPV</p></ProtectedRoute>
    </MemoryRouter>);
    expect(Boolean(screen.queryByText("Halaman SPV"))).toBe(allowed);
  }
);

test("pencarian navbar membuka laporan di sidebar", () => {
  const observer = class { observe() {} disconnect() {} unobserve() {} };
  window.ResizeObserver = window.IntersectionObserver = observer;
  const user = { username: "demo", role: "superadmin" };
  localStorage.setItem("user", JSON.stringify(user));
  render(<MemoryRouter><GlobalSearchProvider>
    <Sidebar role={user.role} /><Navbar user={user} />
  </GlobalSearchProvider></MemoryRouter>);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "laporan" } });
  expect(document.querySelector('a[href="/sales-report"]')).toBeInTheDocument();
  expect(document.querySelector(".highlight-search")).toBeInTheDocument();
});

test("dua komponen berbagi listener transfer pending dan dapat berhenti", () => {
  const { listenPendingTransferRequests } = require("./FirebaseService");
  let publish;
  const unsubscribe = jest.fn();
  listenPendingTransferRequests.mockImplementation(callback => {
    publish = callback;
    return unsubscribe;
  });
  const a = jest.fn(), b = jest.fn();
  const stopA = listenPendingTransferRequestsCached(a);
  const stopB = listenPendingTransferRequestsCached(b);
  expect(listenPendingTransferRequests).toHaveBeenCalledTimes(1);
  publish([{ dari: "A", ke: "B" }]);
  expect(b).toHaveBeenCalledWith([expect.objectContaining({ dari: "A", ke: "B" })]);
  stopA();
  publish([]);
  expect(a).toHaveBeenCalledTimes(2);
  expect(b).toHaveBeenCalledTimes(3);
  stopB();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test("akun lokal dapat ditambah, diganti, dan dihapus", async () => {
  localStorage.setItem("users", "[]");
  const callback = jest.fn();
  const stop = listenUsers(callback);
  await saveUserOnline({ username: "demo", password: "uji" });
  await renameUsername("demo", "baru");
  expect(callback).toHaveBeenLastCalledWith([{ username: "baru", password: "uji" }]);
  await deleteUserOnline("baru");
  expect(callback).toHaveBeenLastCalledWith([]);
  stop();
});
