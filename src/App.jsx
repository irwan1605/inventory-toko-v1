import StoreSales from "./pages/Toko/CardPenjualanToko/CardPenjualanToko";
import Register from "./pages/Register";
import TOKO_LABELS, { storeId } from "./data/TokoLabels";
// src/App.jsx
import React, { useEffect, useState, useCallback } from "react";
import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
  useParams,
  useLocation,
} from "react-router-dom";

/* Layout */
import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";

/* Pages */
import Dashboard from "./pages/Dashboard";
import DashboardToko from "./pages/DashboardToko";
import SalesReport from "./pages/Reports/SalesReport";
import InventoryReport from "./pages/Reports/InventoryReport";
import UserManagement from "./pages/UserManagement";
import StoreAdmins from "./pages/StoreAdmins";
import { setStoreScope } from "./services/storeScope";
import Login from "./pages/Login";
import { db, firebaseError, localMode, emulatorAvailable } from "./lib/firebaseClient";
import { watchSaleRecovery } from "./services/storeSale";
import { auth, login, register, logout as signOut, observeSession, watchAdminAvailability, saveStaffProfile } from "./lib/inventory";
import { startSession, clearSession } from "./utils/sessionManager";
import ServiceHandphone from "./pages/ServiceHandphone";
import ServiceMotorListrik from "./pages/ServiceMotorListrik";
import DataManagement from "./pages/DataManagement";
import StockAccessories from "./pages/stock/StockAccessories";
import StockHandphone from "./pages/stock/StockHandphone";
import StockMotorListrik from "./pages/stock/StockMotorListrik";
import StrukPenjualan from "./pages/StrukPenjualan";
import StrukPenjualanIMEI from "./pages/StrukPenjualanIMEI";
import Invoice from "./pages/Invoice";
import FinanceReportMonthly from "./pages/Reports/FinanceReportMonthly";
import FinanceReport from "./pages/Reports/FinanceReport";
import Sperpart from "./pages/Sperpart";
import { GlobalSearchProvider } from "./context/GlobalSearchContext";

import StockOpname from "./pages/StockOpname";

/* ✨ Fitur Baru — Transfer Barang */
import TransferBarang from "./pages/TransferBarang";

/* ✨ Halaman Baru — Cetak Faktur */
import CetakFaktur from "./pages/CetakFaktur";

/* Guards */
import ProtectedRoute from "./components/ProtectedRoute";

import MasterBarang from "./pages/MasterBarang";
import MasterPembelian from "./pages/MasterPembelian";
import MasterPayment from "./pages/MasterPayment";
import MasterKaryawan from "./pages/MasterKaryawan";
import CardStockOpnameToko from "./pages/Toko/CardStockOpnameToko";
import CardTransferGudangToko from "./pages/Toko/CardTransferGudangToko";
import DetailStockAllToko from "./pages/table/DetailStockAllToko";
import DetailStockToko from "./pages/table/DetailStockToko";
import CetakInvoicePenjualan from "./pages/Print/CetakInvoicePenjualan";
import PrintSuratJalan from "./pages/Print/PrintSuratJalan";
import useAutoLogout from "./hooks/useAutoLogout";
import SummaryPembelianReport from "./pages/Reports/SummaryPembelianReport ";
import SummaryTransferReport from "./pages/Reports/SummaryTransferReport ";
import RefundReport from "./pages/RefundReport";
import CetakSetoranPrePo from "./pages/Print/CetakSetoranPrePo";

/* ===========================
    Utility role → toko
=========================== */
function getAllowedTokoIdFromUser(u) {
  if (!u) return null;
  if (u.role === "superadmin" || u.role === "admin") return null;

  if (u.role?.startsWith("pic_toko")) {
    const roleId = Number(String(u.role).replace("pic_toko", "")) || null;
    const fieldId = Number(u.toko) || null;
    return fieldId ?? roleId ?? 1;
  }
  return null;
}

/* ===========================
   Wrapper Dashboard Toko
=========================== */
function PageContent({children}) {
  const {pathname} = useLocation();
  return <main key={pathname} className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-50">{children}</main>;
}

function StaffSale({user}) {
  const {tokoId}=useParams();
  return tokoId===String(user.toko) ? <StoreSales/> : <Navigate replace to={"/toko/"+user.toko}/>;
}

function StorePage({ user, children }) {
  const { id, tokoId } = useParams();
  const allowed = getAllowedTokoIdFromUser(user);
  if (allowed && storeId(id ?? tokoId) !== allowed) {
    return <Navigate to={"/toko/" + allowed} replace />;
  }
  return children;
}

function TokoWrapper({ user }) {
  const { id } = useParams();
  const tokoId = storeId(id);
  if (!tokoId) return <Navigate to="/dashboard" replace />;

  if (
    user.role === "superadmin" ||
    user.role === "admin" ||
    user.role?.startsWith("spv_toko")
  )
    return <DashboardToko tokoId={tokoId} user={user} />;

  if (user.role?.startsWith("pic_toko")) {
    const allowed = getAllowedTokoIdFromUser(user) ?? 1;
    if (allowed !== tokoId) return <Navigate to={`/toko/${allowed}`} replace />;
    return <DashboardToko tokoId={tokoId} user={user} />;
  }

  return <Navigate to="/dashboard" replace />;
}

/* ===========================
            MAIN APP
=========================== */
export default function App() {
  if (firebaseError) return (
    <main className="min-h-screen grid place-items-center p-6 bg-slate-50">
      <div role="alert" className="max-w-md rounded-xl bg-white p-6 shadow">
        <h1 className="font-bold text-xl">Koneksi Firebase belum siap</h1>
        <p className="mt-2">{firebaseError}</p>
      </div>
    </main>
  );
  return <InventoryApp />;
}

function InventoryApp() {
  const [restoring, setRestoring] = useState(Boolean(auth));
  /* Session user */
  const [user, setUser] = useState(() => {
    try {
      return auth ? null : JSON.parse(localStorage.getItem("user"));
    } catch {
      return null;
    }
  });
  const canManage = ["admin", "superadmin"].includes(user?.role);

  const [status, setStatus] = useState("");
  const logout = useCallback(async () => {
    if (auth) await signOut();
    clearSession();
    setStoreScope(null); setUser(null);
  }, []);
  useAutoLogout(logout);
  useEffect(() => {
    if (user?.role !== "superadmin" || !db?.app) return;
    return watchSaleRecovery(db);
  }, [user?.role]);
  useEffect(() => {
    if (auth) return observeSession(account => {
      if (account || !auth.currentUser) setRestoring(false);
      if (account && !localStorage.getItem("SESSION_EXPIRE")) startSession();
      setStoreScope(account); setUser(account);
    }, setStatus);
  }, []);

  /* persist login session */
  useEffect(() => {
    if (!user || user.role === "pending") {
      localStorage.removeItem("user");
      localStorage.removeItem("userLogin");
      localStorage.removeItem("ROLE_USER");
      localStorage.removeItem("TOKO_LOGIN");
      return;
    }
    const profile = JSON.stringify(user);
    localStorage.setItem("user", profile);
    localStorage.setItem("userLogin", profile);
    localStorage.setItem("ROLE_USER", user.role);
    if (user.toko) localStorage.setItem("TOKO_LOGIN", TOKO_LABELS[user.toko] || "");
    else localStorage.removeItem("TOKO_LOGIN");
  }, [user]);

  const handleLogin = (u) => { startSession(); setStoreScope(u); setUser(u); };
  const handleLogout = logout;

  if (restoring) return <main role="status" className="min-h-screen grid place-items-center">Memeriksa sesi…</main>;

  return (
    <GlobalSearchProvider>
      <Router>
        {emulatorAvailable && !user && <div className="text-center bg-slate-100 text-sm py-2">
          {localMode ? "Mode uji · Akun hanya bisa masuk di emulator. " : "Firebase online · inventory-toko-7d94b "}
          <a className="text-indigo-700 underline" href={window.location.pathname + (localMode ? "?mode=online" : "?mode=demo")}>
            {localMode ? "Gunakan Firebase online" : "Buka emulator untuk uji lokal"}
          </a>
        </div>}
        {status && <div role="status" className="fixed top-2 left-1/2 -translate-x-1/2 z-[9999] bg-slate-900 text-white rounded-lg px-4 py-2">{status}</div>}
        {user?.role === "pending" ? (
          <main className="min-h-screen grid place-items-center p-4">
            <section className="w-full max-w-md space-y-4 rounded-2xl shadow-xl p-6">
              <h1 className="text-xl font-bold">{user.request?.deleted ? "Akses dicabut" : user.denied ? "Menunggu akses toko" : "Akses belum dapat diperiksa"}</h1>
              <p className="break-all">Anda masuk sebagai {user.username}.</p>
              {user.request?.deleted ? <p>Profil Anda telah dihapus. Hubungi Superadmin.</p> : user.request?.toko ? <p>Menunggu persetujuan Superadmin untuk {TOKO_LABELS[user.request.toko]}.</p> :
                user.retryProfile ? <div role="alert">Akun sudah dibuat, tetapi profil toko belum tersimpan.{" "}
                  <button className="text-indigo-700 underline" onClick={() =>
                    saveStaffProfile(auth.currentUser, user.retryProfile).catch(() => window.alert("Gagal menyimpan profil. Periksa koneksi dan izin database."))}>
                    Simpan ulang profil
                  </button>
                </div> : user.denied && <p>Akses belum diberikan. Maksimal tiga akun superadmin dapat mengakses dashboard.</p>}
              <code className="block break-all bg-slate-100 p-3 rounded">{user.uid}</code>
              <button className="bg-indigo-600 rounded-lg text-white py-2 px-4" onClick={() => window.location.reload()}>Periksa lagi</button>
              <button className="ml-4 text-indigo-700" onClick={logout}>Keluar</button>
            </section>
          </main>
        ) : ["admin","picadmin"].includes(user?.role) ? (
          <div key={[user.uid,user.role,user.storeKey,user.toko].join(":")} className="flex flex-col lg:flex-row h-screen overflow-hidden">
            <Sidebar role={user.role} toko={user.toko} onLogout={handleLogout}/>
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <Navbar user={user} onLogout={handleLogout}/>
              <PageContent>
                <Routes>
                  <Route path={"/toko/"+user.toko} element={<DashboardToko user={user} tokoId={user.toko}/>}/>
                  <Route path="/toko/:tokoId/penjualan" element={<StaffSale user={user}/>}/>
                  <Route path="/penjualan" element={<Navigate replace to={"/toko/"+user.toko+"/penjualan"}/>}/>
                  <Route path="/sales-report" element={<SalesReport/>}/>
                  <Route path="/laporan-retur" element={<RefundReport/>}/>
                  <Route path="/inventory-report" element={<InventoryReport/>}/>
                  <Route path="/table/detail-stock-toko" element={<DetailStockToko namaToko={TOKO_LABELS[user.toko]}/>}/>
                  <Route path="/stok-opname" element={<StockOpname/>}/>
                  <Route path="/laporan-summary-transfer" element={<SummaryTransferReport/>}/>
                  <Route path="/laporan-summary-pembelian" element={<SummaryPembelianReport/>}/>
                  <Route path="/finance-report" element={<FinanceReport/>}/>
                  <Route path="/transfer-barang" element={<TransferBarang/>}/>
                  <Route path="/surat-jalan/:id" element={<PrintSuratJalan/>}/>
                  {user.role==="picadmin" && <Route path="/user-management" element={<StoreAdmins user={user}/>}/>}
                  <Route path="*" element={<Navigate to={"/toko/"+user.toko} replace/>}/>
                </Routes>
              </PageContent>
            </div>
          </div>
        ) : !user ? (
          /* ======================== LOGIN MODE ========================= */
          <Routes>
            <Route
              path="/"
              element={<Login authenticate={auth ? login : null} onLogin={handleLogin} />}
            />
            <Route path="/register" element={<Register watchAvailability={watchAdminAvailability} register={register} local={localMode} />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        ) : (
          /* ======================== LOGGED IN MODE ===================== */
          <div className="flex flex-col lg:flex-row h-screen overflow-hidden">
            <Sidebar
              role={user.role}
              toko={user.toko}
              onLogout={handleLogout}
            />

            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <Navbar user={user} onLogout={handleLogout} />

              <PageContent>
                <Routes>
                  <Route
                    path="/"
                    element={
                      user?.role?.startsWith("pic_toko") ? (
                        <Navigate
                          to={`/toko/${getAllowedTokoIdFromUser(user)}`}
                          replace
                        />
                      ) : (
                        <Navigate to="/dashboard" replace />
                      )
                    }
                  />

                  {/* Dashboard pusat realtime */}
                  <Route
                    path="/dashboard"
                    element={
                      user?.role?.startsWith("pic_toko") ? (
                        <Navigate
                          to={`/toko/${getAllowedTokoIdFromUser(user)}`}
                          replace
                        />
                      ) : (
                        <ProtectedRoute
                          allowedRoles={["superadmin", "admin", "spv_toko"]}
                        >
                          <Dashboard user={user} />
                        </ProtectedRoute>
                      )
                    }
                  />

                  {/* Dashboard Toko - Realtime per toko */}
                  <Route
                    path="/toko/:id"
                    element={
                      <ProtectedRoute
                        allowedRoles={[
                          "superadmin",
                          "admin",
                          "pic_toko",
                          "spv_toko",
                        ]}
                      >
                        <TokoWrapper user={user} />
                      </ProtectedRoute>
                    }
                  />

                  {/* Modul per toko */}
                  <Route path="/penjualan" element={<StorePage user={user}><StoreSales /></StorePage>} />
                  <Route path="/toko/:tokoId/penjualan" element={<StorePage user={user}><StoreSales /></StorePage>} />
                  <Route path="/laporan-retur" element={<RefundReport />} />
                  <Route
                    path="/print/cetak-invoice-penjualan"
                    element={<CetakInvoicePenjualan />}
                  />
                  <Route
                    path="/toko/:tokoId/stock-opname"
                    element={<StorePage user={user}><CardStockOpnameToko /></StorePage>}
                  />
                  <Route
                    path="/toko/:tokoId/transfer-gudang"
                    element={<StorePage user={user}><CardTransferGudangToko /></StorePage>}
                  />

                  {/* Management User */}
                  <Route
                    path="/user-management"
                    element={
                      <ProtectedRoute allowedRoles={["superadmin"]}>
                        <UserManagement user={user} />
                      </ProtectedRoute>
                    }
                  />

                  {/* Reports */}
                  <Route path="/sales-report" element={<SalesReport />} />
                  <Route
                    path="/inventory-report"
                    element={<InventoryReport />}
                  />
                  <Route
                    path="/laporan-summary-transfer"
                    element={<SummaryTransferReport />}
                  />
                  <Route
                    path="/surat-jalan/:id"
                    element={<PrintSuratJalan />}
                  />

                  <Route
                    path="/laporan-summary-pembelian"
                    element={<SummaryPembelianReport />}
                  />

                  <Route
                    path="/table/detail-stock-all-toko"
                    element={<DetailStockAllToko />}
                  />
                  <Route
                    path="/table/detail-stock-toko"
                    element={<DetailStockToko />}
                  />

                  <Route path="/keuangan" element={<Navigate to="/finance-report" replace />} />
                  <Route path="/finance-report" element={<FinanceReport />} />
                  <Route
                    path="/finance-report-monthly"
                    element={<FinanceReportMonthly />}
                  />
                  <Route path="/stok-opname" element={<StockOpname />} />
                  <Route
                    path="/master-barang"
                    element={
                      !canManage ? <Navigate to="/dashboard" /> : <MasterBarang />
                    }
                  />
                  <Route
                    path="/master-pembelian"
                    element={
                      !canManage ? <Navigate to="/dashboard" /> : <MasterPembelian />
                    }
                  />

                  {/* Master Penjualan – BARU */}
                  <Route
                    path="/master-payment"
                    element={
                      !canManage ? <Navigate to="/dashboard" /> : <MasterPayment />
                    }
                  />
                  <Route
                    path="/master-karyawan"
                    element={
                      !canManage ? <Navigate to="/dashboard" /> : <MasterKaryawan />
                    }
                  />

                  {/* Produk */}

                  {/* MASTER MANAGEMENT */}
                  <Route
                    path="/data-management"
                    element={
                      !canManage ? <Navigate to="/dashboard" /> : <DataManagement />
                    }
                  />

                  {/* Cetak Faktur PRO MAX (halaman khusus) */}
                  <Route path="/cetak-faktur" element={<CetakFaktur />} />

                  {/* Invoice PRO MAX (utama) */}
                  <Route path="/invoice" element={<Invoice />} />

                  <Route
                    path="/cetak-setoran-prepo"
                    element={<CetakSetoranPrePo />}
                  />

                  {/* Alias tambahan untuk mode PRO & Preview */}
                  <Route path="/invoice-pro" element={<Invoice />} />
                  <Route path="/invoice-preview" element={<Invoice />} />

                  <Route path="/struk-penjualan" element={<StrukPenjualan />} />
                  <Route
                    path="/struk-penjualan-imei"
                    element={<StrukPenjualanIMEI />}
                  />

                  {/* Service */}
                  <Route
                    path="/service-handphone"
                    element={<ServiceHandphone user={user} />}
                  />
                  <Route
                    path="/service-motor-listrik"
                    element={<ServiceMotorListrik user={user} />}
                  />

                  {/* Sparepart */}
                  <Route path="/modul-sparepart" element={<Sperpart />} />

                  {/* ✨ Fitur Baru — Transfer Barang */}
                  <Route path="/transfer-barang" element={<TransferBarang />} />

                  {/* Stok */}
                  <Route path="/toko/:id/stock-accessories" element={<StorePage user={user}><StockAccessories /></StorePage>} />
                  <Route path="/toko/:id/stock-handphone" element={<StorePage user={user}><StockHandphone /></StorePage>} />
                  <Route path="/toko/:id/stock-motor-listrik" element={<StorePage user={user}><StockMotorListrik /></StorePage>} />
                  <Route
                    path="/stock-accessories"
                    element={<StockAccessories />}
                  />
                  <Route path="/stock-handphone" element={<StockHandphone />} />
                  <Route
                    path="/stock-motor-listrik"
                    element={<StockMotorListrik />}
                  />

                  {/* Fallback */}
                  <Route
                    path="*"
                    element={<Navigate to="/dashboard" replace />}
                  />
                </Routes>
              </PageContent>
            </div>
          </div>
        )}
      </Router>
    </GlobalSearchProvider>
  );
}
