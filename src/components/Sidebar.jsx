import TOKO_LABELS, { ALL_TOKO_IDS } from "../data/TokoLabels";
import React, { useRef, useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, LayoutDashboard, Store, ShoppingCart, Database, BarChart3, ArrowLeftRight, Printer, Wrench, Settings, Users, ChevronDown } from "lucide-react";
import "./Sidebar.css";
import { useGlobalSearch } from "../context/GlobalSearchContext";
import { listenPendingTransferRequestsCached as listenPendingTransferRequests } from "../services/FirebaseCache";

import { FaStore, FaMoneyCheckAlt } from "react-icons/fa";
import { BsGraphUp, BsTagsFill } from "react-icons/bs";
import { AiOutlineDatabase } from "react-icons/ai";

function Menu({stores,role,onChoose}) {
  const {pathname} = useLocation();
  const {searchQuery,setSearchQuery} = useGlobalSearch();
  const [expanded,setExpanded] = useState({});
  const q = searchQuery.trim().toLowerCase();
  const staff = ["admin","picadmin"].includes(role);
  const groups = [
    ["Dashboard Pusat",LayoutDashboard,"/dashboard"],
    ["Dashboard Toko",Store,stores.map(id=>[TOKO_LABELS[id],"/toko/"+id])],
    ["Pembelian",ShoppingCart,"/master-pembelian",role.startsWith("spv_toko")],
    ["Master Data",Database,[
      ["Master Barang","/master-barang"],["Master Payment","/master-payment"],
      ["Master Karyawan","/master-karyawan"],["Master Management","/data-management"]
    ],role.startsWith("spv_toko")],
    ["Laporan",BarChart3,[
      ["Laporan Penjualan","/sales-report"],["Laporan Retur","/laporan-retur"],
      ["Laporan Persediaan","/inventory-report"],["Laporan Stok Opname","/stok-opname"],
      ["Summary Transfer Barang","/laporan-summary-transfer"],["Summary Pembelian","/laporan-summary-pembelian"],
      ["Laporan Keuangan","/finance-report"]
    ]],
    ["Transfer Gudang",ArrowLeftRight,"/transfer-barang"],
    ["Cetak Dokumen",Printer,[["Cetak Faktur","/cetak-faktur"],["Cetak Invoice","/invoice"]]],
    ["Modul Sparepart",Settings,"/modul-sparepart"],
    ["Operasional",Wrench,[
      ["Penjualan Toko","/penjualan"],
      ["Servis handphone","/service-handphone"],["Servis motor listrik","/service-motor-listrik"],
      ["Keuangan bulanan","/finance-report-monthly"],["Struk penjualan","/struk-penjualan"],
      ["Struk IMEI","/struk-penjualan-imei"]
    ],role!=="superadmin"],
    ["User Management",Users,"/user-management",role!=="superadmin" && role!=="picadmin"]
  ].filter(([label])=>!staff || ["Dashboard Toko","Laporan","Transfer Gudang","User Management"].includes(label));
  const matches = label=>label.toLowerCase().includes(q);
  const link = (label,path,Icon)=>(
    <Link key={path} to={path} aria-current={pathname===path ? "page" : undefined}
      className={q ? "highlight-search" : ""}
      onClick={()=>{if(q) setSearchQuery("");onChoose();}}>
      {Icon && <Icon size={18} aria-hidden="true"/>}{label}
    </Link>
  );
  const items = groups.map(([label,Icon,target,hidden])=>{
    if(hidden) return null;
    if(typeof target==="string") return matches(label) ? link(label,target,Icon) : null;
    const children=target.filter(([name])=>matches(label)||matches(name));
    if(!children.length) return null;
    const active=children.some(([,path])=>path===pathname || (path==="/penjualan" && pathname.endsWith("/penjualan")));
    const open=!!q || (expanded[label] ?? active);
    return <div key={label}>
      <button type="button" aria-expanded={open} className={active ? "current-group" : ""}
        onClick={()=>{if(q) setSearchQuery("");setExpanded({...expanded,[label]:!open});}}>
        <Icon size={18} aria-hidden="true"/>{label}<ChevronDown size={16} className="ml-auto" aria-hidden="true"/>
      </button>
      {open && <div className="menu-children">{children.map(([name,path])=>link(name,path))}</div>}
    </div>;
  }).filter(Boolean);
  return <div className="inventory-menu">{items.length ? items : <p className="p-3">Menu tidak ditemukan.</p>}</div>;
}

const notifSound = new Audio("/notif.mp3");

// =======================
// TOKO LIST (UPDATED + PUSAT)
// =======================

const transferTime = (transfer) => {
  const raw =
    transfer?.updatedAt ||
    transfer?.UPDATE_AT ||
    transfer?.createdAt ||
    transfer?.tanggal ||
    transfer?.TANGGAL ||
    0;
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  return new Date(raw).getTime() || 0;
};

const transferId = (transfer) => String(transfer?.id || transfer?.key || "");

const isNewerTransfer = (candidate, dismissed) => {
  if (!dismissed?.id) return true;
  const candidateId = transferId(candidate);

  // ID sama dengan isi berbeda berarti record tersebut benar-benar di-update.
  if (candidateId === dismissed.id) return true;

  const candidateTime = transferTime(candidate);
  const dismissedTime = Number(dismissed.time || 0);
  if (candidateTime || dismissedTime) return candidateTime > dismissedTime;
  return candidateId.localeCompare(dismissed.id) > 0;
};

// Signature berubah bila transfer yang sama benar-benar diperbarui. Karena itu
// update baru boleh tampil lagi, sedangkan render/snapshot ulang tidak.
const transferSignature = (transfer) =>
  JSON.stringify({
    id: transfer?.id || transfer?.key || "",
    updatedAt: transfer?.updatedAt || transfer?.UPDATE_AT || "",
    status: transfer?.status || "",
    dari: transfer?.dari || transfer?.tokoPengirim || "",
    ke: transfer?.ke || "",
    barang: transfer?.barang || transfer?.namaBarang || "",
    qty: transfer?.qty || "",
    imeis: transfer?.imeis || [],
  });

const Sidebar = ({ role, toko, onLogout }) => {
  const location = useLocation();
  const activePath = location.pathname;
  const [transferNotif, setTransferNotif] = useState(0);
  const [showPopup, setShowPopup] = useState(false);
  const [popupData, setPopupData] = useState(null);
  const notificationStorageKey = `TRANSFER_NOTIF_CLOSED:${String(
    role || ""
  ).toLowerCase()}:${String(toko || "")}`;
  const activePopupSignature = useRef(null);

  const isSPV = String(role || "").startsWith("spv_toko");
  const isSuper = role === "superadmin" || role === "admin" || isSPV;

  const picMatch = /^pic_toko(\d+)$/i.exec(role || "");
  const picTokoId = picMatch ? Number(picMatch[1]) : toko ? Number(toko) : null;

  const [showSubMenuDashboardToko, setShowSubMenuDashboardToko] =
    useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const {searchQuery,setSearchQuery} = useGlobalSearch();
  const panelRef = useRef(null);
  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    const role = String(user?.role || "").toLowerCase();
    const tokoId = user?.toko;

    // Notifikasi transfer berlaku untuk PIC dan SPV toko.
    if (
      (!role.startsWith("pic_toko") && !role.startsWith("spv_toko")) ||
      !tokoId
    )
      return;

    const tokoName = TOKO_LABELS[tokoId];

    const unsub = listenPendingTransferRequests((rows) => {
      const pending = (rows || []).filter(
        (t) =>
          String(t.ke).toUpperCase() === String(tokoName).toUpperCase()
      );

      // ✅ UPDATE BADGE JUMLAH
      setTransferNotif(pending.length);

      if (!pending.length) {
        activePopupSignature.current = null;
        setPopupData(null);
        setShowPopup(false);
        return;
      }

      // Hanya satu transfer terbaru. Push ID Firebase dipakai sebagai fallback
      // kronologis bila data lama belum mempunyai createdAt/updatedAt.
      const latest = [...pending].sort((a, b) => {
        const byTime = transferTime(b) - transferTime(a);
        if (byTime) return byTime;
        return String(b.id || b.key || "").localeCompare(
          String(a.id || a.key || "")
        );
      })[0];
      const signature = transferSignature(latest);
      const dismissedRaw = localStorage.getItem(notificationStorageKey);
      let dismissed = null;
      try {
        const parsed = dismissedRaw ? JSON.parse(dismissedRaw) : null;
        dismissed = parsed?.signature ? parsed : { signature: dismissedRaw };
      } catch {
        // Kompatibilitas value lama yang hanya berisi signature.
        dismissed = { signature: dismissedRaw };
      }

      if (
        signature === dismissed?.signature ||
        !isNewerTransfer(latest, dismissed) ||
        signature === activePopupSignature.current
      )
        return;

      activePopupSignature.current = signature;
      setPopupData(latest);
      setShowPopup(true);
      notifSound.play().catch(() => {});
    });

    return () => unsub && unsub();
  }, [notificationStorageKey]);

  const closeTransferPopup = () => {
    if (popupData) {
      localStorage.setItem(
        notificationStorageKey,
        JSON.stringify({
          signature: transferSignature(popupData),
          id: transferId(popupData),
          time: transferTime(popupData),
        })
      );
    }
    setShowPopup(false);
  };

  // ESC Close
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [activePath]);
  // ===========================
  // FIXED: Auto Focus (inside useEffect, NOT conditional outside)
  // ===========================
  useEffect(() => {
    if (!mobileOpen || !panelRef.current) return;

    const firstFocusable = panelRef.current.querySelector(
      "a,button,input,select"
    );
    firstFocusable?.focus();
  }, [mobileOpen]);

  const visibleTokoIds = ["admin","picadmin"].includes(role) ? [Number(toko)] : isSuper ? ALL_TOKO_IDS : picTokoId ? [picTokoId] : [];

  const handleLogout = () => {
    try {
      localStorage.removeItem("user");
    } finally {
      if (typeof onLogout === "function") onLogout();
    }
  };

  // ===========================
  // SIDEBAR BODY
  // ===========================
  const sidebarBody = (
    <>
      <div className="px-5 py-5 border-b border-white/10 mb-3">
        <img src="/logoMMT.png" alt="Mila Phone" className="w-32 h-12 object-contain object-left" />
        <p className="mt-2 text-xs text-blue-200">{TOKO_LABELS[picTokoId] || "PT. Mila Media Telekomunikasi"}</p>
      </div>
      <nav aria-label="Menu utama">
        {(isSuper || role==="picadmin") ? <Menu stores={visibleTokoIds} role={role} onChoose={()=>setMobileOpen(false)}/> : (
          <>
            <button
              onClick={() => setShowSubMenuDashboardToko((s) => !s)}
              className="w-full flex items-center p-3 hover:bg-blue-500 text-left"
            >
              <FaStore className="text-xl" />
              <span className="ml-2">DASHBOARD TOKO</span>
            </button>

            {showSubMenuDashboardToko && (
              <ul className="pl-6">
                {visibleTokoIds.length === 1 ? (
                  <li>
                    <Link
                      to={`/toko/${visibleTokoIds[0]}`}
                      className={`flex items-center p-2 hover:bg-blue-500 ${
                        activePath === `/toko/${visibleTokoIds[0]}`
                          ? "bg-blue-600"
                          : ""
                      }`}
                    >
                      <FaStore className="text-sm" />
                      <span className="ml-2">
                        {TOKO_LABELS[visibleTokoIds[0]]}
                      </span>
                    </Link>
                  </li>
                ) : (
                  <li className="text-xs p-2">Akun PIC belum terhubung</li>
                )}
              </ul>
            )}

            {/* 2️⃣ LAPORAN PENJUALAN TOKO SENDIRI */}
            <Link
              to="/sales-report"
              state={{ onlyMyToko: true }}
              className="flex items-center p-3 hover:bg-blue-500"
            >
              <BsGraphUp className="text-xl" />
              <span className="ml-2">LAPORAN PENJUALAN</span>
            </Link>

            {/* 3️⃣ LAPORAN STOK TOKO SENDIRI */}
            <Link
              to="/inventory-report"
              state={{ onlyMyToko: true }}
              className="flex items-center p-3 hover:bg-blue-500"
            >
              <BsTagsFill className="text-xl" />
              <span className="ml-2">LAPORAN PERSEDIAAN</span>
            </Link>

            {/* ✅ FINANCE REPORT SETORAN - PIC ONLY TOKO SENDIRI */}
            <Link
              to="/finance-report"
              state={{
                onlyMyToko: true,
                tokoId: picTokoId,
                tokoName: TOKO_LABELS[picTokoId],
              }}
              className={`flex items-center p-3 hover:bg-blue-500 ${
                activePath === "/finance-report" ? "bg-blue-600" : ""
              }`}
            >
              <FaMoneyCheckAlt className="text-xl" />
              <span className="ml-2">LAPORAN KEUANGAN</span>
            </Link>

            <Link
              to="/stok-opname"
              state={{
                onlyMyToko: true,
                tokoId: picTokoId,
              }}
              className={`flex items-center p-2 hover:bg-blue-500 ${
                activePath === "/stok-opname" ? "bg-blue-600" : ""
              }`}
            >
              <AiOutlineDatabase className="text-lg" />
              <span className="ml-2">Laporan Stok Opname</span>
            </Link>

            {/* 4️⃣ TRANSFER GUDANG TOKO SENDIRI (REALTIME LOGIN PIC) */}
            <Link
              to="/transfer-barang"
              state={{
                onlyMyToko: true,
                tokoId: picTokoId,
              }}
              className="flex items-center p-3 hover:bg-blue-500 relative"
            >
              <AiOutlineDatabase className="text-xl" />
              <span className="ml-2 font-bold">TRANSFER GUDANG</span>

              {transferNotif > 0 && (
                <span className="absolute right-3 top-2 bg-red-600 text-white text-xs px-2 py-0.5 rounded-full animate-pulse">
                  {transferNotif}
                </span>
              )}
            </Link>
          </>
        )}
      </nav>

      <div className="p-4 mt-auto">
        <button onClick={handleLogout} className="menu-exit">
          <LogOut size={18} className="logout-icon" />
          <span>Keluar</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      <div className="lg:hidden flex items-center gap-3 bg-white px-4 py-2 border-b">
        <button aria-label="Buka menu" className="hamburger-btn" onClick={()=>setMobileOpen(true)}>
          <span className="hamburger-bar"/><span className="hamburger-bar"/><span className="hamburger-bar"/>
        </button>
        <span className="font-semibold">Mila Phone</span>
      </div>
      {mobileOpen && <>
      {/* OVERLAY (Mobile) */}
      <div
        className={`sidebar-overlay lg:hidden ${mobileOpen ? "show" : ""}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* PANEL (Mobile) */}
      <aside
        ref={panelRef}
        className={`sidebar-panel lg:hidden ${mobileOpen ? "open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Navigasi"
      >
        <div className="bg-slate-900 w-full h-full text-white flex flex-col">
          <div className="flex items-center justify-between p-3 border-b border-white/10">
            <span className="font-semibold">Navigasi</span>
            <button
              className="close-btn"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
            >
              ✕
            </button>
          </div>

          <input type="search" aria-label="Cari menu di panel" placeholder="Cari menu…" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} className="m-3 rounded-lg p-2 text-slate-900"/>
          <div className="overflow-y-auto flex-1"
          >
            <div  className="px-0">
              {sidebarBody}
            </div>
          </div>
        </div>
      </aside>
      </>}
      <aside className="hidden lg:flex bg-slate-900 w-64 shrink-0 h-screen text-white z-40">
        <div className="overflow-y-auto w-full">{sidebarBody}</div>
      </aside>
      {/* ================= POPUP NOTIFIKASI TRANSFER PIC ================= */}
      {showPopup && popupData && (
        <div className="fixed bottom-6 right-6 z-[9999] bg-gradient-to-r from-indigo-600 to-blue-600 text-white p-4 rounded-xl shadow-2xl w-72 animate-bounce">
          <div className="font-bold text-sm mb-1">📦 TRANSFER BARU MASUK!</div>
          <div className="text-xs">
            <div>
              <b>Dari:</b> {popupData.dari || popupData.tokoPengirim || "-"}
            </div>
            <div>
              <b>Barang:</b> {popupData.barang || popupData.namaBarang || "-"}
            </div>
          </div>

          <button
            onClick={closeTransferPopup}
            className="mt-2 w-full bg-white text-indigo-700 py-1 rounded text-xs font-bold hover:bg-indigo-100"
          >
            TUTUP
          </button>
        </div>
      )}
    </>
  );
};

export default Sidebar;
