import React from "react";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import { readFileSync } from "fs";
import { join } from "path";

const code = readFileSync(join(__dirname, "App.jsx"), "utf8");
const profile = { email: "owner@example.test", active: true, role: "superadmin" };
const session = { username: profile.email, role: profile.role, toko: null };
let notify;
jest.doMock("./lib/firebaseClient", () => ({ auth: {}, db: {} }));
jest.doMock("./lib/inventory", () => ({
  auth: { currentUser: { uid: "owner" } },
  observeSession(fn) { notify = fn; fn(null); return () => {}; }
}));
jest.doMock("./services/FirebaseService", () => ({ listenMasterToko: () => () => {} }));
jest.doMock("firebase/database", () => ({
  ref: (_, path) => path,
  query:(path,key,value)=>[path,key,value].join("/"),
  orderByChild:key=>key, equalTo:value=>value,
  onValue(path, cb) {
    const base={toko:2,storeKey:"2",role:"admin",active:true};
    const scoped={
      "profiles/adminStore/2":{
        mine:{...base,name:"Admin Cabang",email:"own@example.test"},
        blocked:{...base,name:"Admin Menunggu",active:false},
        other:{...base,name:"Admin Luar",storeKey:"1",toko:1},
        pic:{...base,name:"PIC Lain",role:"picadmin"}
      },
      "toko/CIBINONG/transaksi":{},
      "toko/2/transaksi":{
        sale:{invoice:"INV-LOCAL",toko:"CIBINONG",items:[{namaBarang:"Ponsel",qty:1}],payment:{grandTotal:500}},
        refund:{NO_INVOICE:"REF-LOCAL",NAMA_TOKO:"CIBINONG",PAYMENT_METODE:"REFUND",QTY:1,NAMA_BARANG:"Case"},
        count:{NO_INVOICE:"OPN-LOCAL",NAMA_TOKO:"CIBINONG",PAYMENT_METODE:"STOK OPNAME",QTY:1},
        outside:{invoice:"INV-OUTSIDE",toko:"PITARA",items:[{namaBarang:"Ponsel",qty:1}]}
      },
      "transfer_barang/tokoPengirim/CIBINONG":{out:{noDo:"DO-OUT",tokoPengirim:"CIBINONG",ke:"PITARA",qty:2,status:"Approved"}},
      "transfer_barang/ke/CIBINONG":{in:{noDo:"DO-IN",tokoPengirim:"BENGKEL",ke:"CIBINONG",qty:1,status:"Pending"}}
    };
    if(scoped[path]){cb({val:()=>scoped[path]});return jest.fn();}
    expect(path).toBe("profiles");
    cb({ val: () => ({ owner: profile }) });
    return () => {};
  }
}));
// Exercise actual router, guards and user table, isolating page-specific data sources.
for (const [, path] of code.matchAll(/from "(\.\/pages\/[^"]+)"/g)) {
  if (!["./pages/UserManagement","./pages/StoreAdmins"].includes(path)) jest.doMock(path, () => () => <div data-testid="page">{path}</div>);
}
jest.doMock("./components/Navbar", () => () => null);
jest.doMock("./services/FirebaseCache", () => ({}));
const App = require("./App").default;
const staff=role=>({role,uid:"staff",username:"staff@example.test",toko:2,storeKey:"2"});
test.each(["admin","picadmin"])("%s hanya melihat halaman dan data toko sendiri",role=>{
  window.history.replaceState({}, "", "/toko/1");
  render(<App/>);
  act(()=>notify(staff(role)));
  expect(window.location.pathname).toBe("/toko/2");
  const nav=within(screen.getByRole("navigation",{name:"Menu utama"}));
  expect(screen.getByTestId("page")).toHaveTextContent("DashboardToko");
  expect(nav.queryByText("Dashboard Pusat")).toBeNull();
  fireEvent.click(nav.getByText("Laporan"));
  for(const [name,expected] of [["Laporan Penjualan","SalesReport"],["Laporan Retur","RefundReport"],
    ["Laporan Persediaan","InventoryReport"],["Summary Pembelian","SummaryPembelianReport"],
    ["Laporan Keuangan","FinanceReport"],["Laporan Stok Opname","StockOpname"],
    ["Summary Transfer Barang","SummaryTransferReport"],["Transfer Gudang","TransferBarang"]]){
    fireEvent.click(nav.getByRole("link",{name}));
    expect(screen.getByTestId("page")).toHaveTextContent(expected);
  }
  if(role==="picadmin"){
    fireEvent.click(nav.getByRole("link",{name:"User Management"}));
    expect(screen.getByText("Admin Cabang")).toBeVisible();
    expect(screen.queryByText(/Admin Menunggu|Admin Luar|PIC Lain/)).toBeNull();
    expect(screen.getByText("Hapus")).toBeVisible();
    fireEvent.click(screen.getByText("Edit"));
    expect(screen.getByLabelText("Nama user")).toHaveValue("Admin Cabang");
    act(()=>notify(staff("admin")));
    expect(window.location.pathname).toBe("/toko/2");
    expect(screen.queryByText("Admin Cabang")).toBeNull();
  }else expect(nav.queryByText("User Management")).toBeNull();
});

test.each(["/user-management","/dashboard","/master-barang","/toko/1/penjualan","/master-pembelian"])(
  "Admin ditolak di URL %s",path=>{
    window.history.replaceState({}, "", path);
    render(<App/>);
    act(()=>notify(staff("admin")));
    expect(window.location.pathname).toBe("/toko/2");
    expect(screen.getByTestId("page")).toHaveTextContent("DashboardToko");
  });
test.each(["picadmin","admin"])("%s membuka penjualan hanya untuk toko sendiri",role=>{
  window.history.replaceState({}, "", "/toko/2/penjualan");
  render(<App/>);
  act(()=>notify(staff(role)));
  expect(screen.getByTestId("page")).toHaveTextContent("CardPenjualanToko");
});
const paths = [...code.matchAll(/path="(\/[^"]+)"/g)].map(match => match[1])
  .filter(path => path !== "/register").map(path => path.replace(/:(id|tokoId)/g,"2"));

test.each(paths)("superadmin can restore a session at %s", path => {
  localStorage.clear();
  window.history.replaceState({}, "", path);
  render(<App />);
  expect(window.location.pathname).toBe(path);
  act(() => {
    localStorage.setItem("user", JSON.stringify(session));
    notify(session);
  });
  expect(window.location.pathname).toBe(path === "/keuangan" ? "/finance-report" : path);
  if (path === "/user-management") {
    expect(screen.getByText(profile.email)).toBeInTheDocument();
    expect(screen.getByText("Penuh")).toBeInTheDocument();
  } else expect(screen.getByTestId("page")).toBeInTheDocument();
});

test("semua tautan menu membuka rute yang terdaftar dan panel seluler menutup",()=>{
  localStorage.clear();
  window.history.replaceState({}, "", "/dashboard");
  render(<App/>);
  act(()=>{
    localStorage.setItem("user",JSON.stringify(session));
    notify(session);
  });
  const nav=screen.getByRole("navigation",{name:"Menu utama"});
  within(nav).getAllByRole("button").forEach(button=>fireEvent.click(button));
  const links=within(nav).getAllByRole("link");
  expect(links).toHaveLength(36);
  for(const link of links){
    const path=link.getAttribute("href");
    expect(paths).toContain(path.replace(/^\/toko\/\d+$/,"/toko/2"));
    fireEvent.click(link);
    expect(window.location.pathname).toBe(path);
    expect(link).toHaveAttribute("aria-current","page");
    if(path==="/user-management") expect(screen.getByText("Penuh")).toBeVisible();
    else expect(screen.getByTestId("page")).toBeInTheDocument();
  }
  fireEvent.click(screen.getByLabelText("Buka menu"));
  const panel=within(screen.getByRole("dialog"));
  fireEvent.change(panel.getByRole("searchbox"),{target:{value:"servis motor"}});
  fireEvent.click(panel.getByRole("link",{name:"Servis motor listrik"}));
  expect(window.location.pathname).toBe("/service-motor-listrik");
  expect(screen.queryByRole("dialog")).toBeNull();
});
