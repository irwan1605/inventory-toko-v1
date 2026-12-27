import { selectReportableSales } from "../utils/sales/selectReportableSales";
import TOKO_LABELS from "../data/TokoLabels";
// src/pages/Dashboard.jsx — DASHBOARD PUSAT CILANGKAP PUSAT
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ClipboardCheck, ArrowLeftRight, ShoppingCart, Receipt, Package, Wallet, CalendarDays, Banknote, Boxes } from "lucide-react";
import "./DashboardLayout.css";
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
} from "recharts";
import CardPenjualanToko from "../features/dashboad/CardPenjualanToko";
import { listenAllTransaksiCached } from "../services/FirebaseCache";
const TOKO_LIST = Object.values(TOKO_LABELS);

export default function Dashboard() {

  /* ================= STATE ================= */
  const [dataTransaksi, setDataTransaksi] = useState([]);
  useEffect(()=>listenAllTransaksiCached(setDataTransaksi),[]);
  const penjualanList = useMemo(()=>selectReportableSales(dataTransaksi),[dataTransaksi]);
  // Satu agregasi untuk seluruh KPI penjualan. Dengan begitu satu snapshot
  // Firebase tidak dipindai ulang oleh setiap card dan komponen anak.
  const dashboardSummary = useMemo(() => {
    const now = new Date();
    const todayLocal = now.toLocaleDateString("en-CA");
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const invoiceHari = new Set();
    const invoiceBulan = new Set();
    const invoiceHariToko = new Set();
    const invoiceBulanToko = new Set();
    const invoicePiutang = new Set();
    let totalNominalHariIni = 0;
    let totalNominalBulanIni = 0;
    let totalBarangTerjualBulanIni = 0;
    const tokoMap = Object.fromEntries(
      TOKO_LIST.map((toko) => [
        toko,
        {
          toko,
          omzetHariIni: 0,
          omzetBulanIni: 0,
          transaksiHariIni: 0,
          transaksiBulanIni: 0,
        },
      ])
    );
    const daily = new Map();
    const monthly = new Map();

    for (const trx of penjualanList) {


      const invoice = String(
        trx?.invoice || trx?.NO_INVOICE || trx?.noInvoice || ""
      ).trim();
      if (!invoice) continue;

      const rawDate = trx?.tanggal || trx?.createdAt || trx?.TANGGAL_TRANSAKSI;
      if (!rawDate) continue;
      const date = new Date(rawDate);
      if (Number.isNaN(date.getTime())) continue;

      const tanggal = date.toLocaleDateString("en-CA");
      const toko = String(trx?.toko || trx?.NAMA_TOKO || trx?.TOKO || "")
        .trim()
        .toUpperCase();
      const total =
        Number(trx?.payment?.grandTotal || 0) ||
        Number(trx?.GRAND_TOTAL || 0) ||
        (Array.isArray(trx?.items)
          ? trx.items.reduce(
              (sum, item) =>
                sum + Number(item.qty || 0) * Number(item.hargaAktif || 0),
              0
            ) + Number(trx?.payment?.nominalMdr || 0)
          : Number(trx?.TOTAL || 0));
      const qty = Array.isArray(trx?.items)
        ? trx.items.reduce((sum, item) => sum + Number(item.qty || 0), 0)
        : Number(trx?.QTY || trx?.qty || 1);
      const key = `${toko}|${invoice}`;

      const isPiutang =
        String(trx?.SYSTEM_PAYMENT || "").toUpperCase() === "PIUTANG" ||
        String(trx?.systemPayment || "").toUpperCase() === "PIUTANG" ||
        String(trx?.payment?.paymentMethod || trx?.paymentMethod || "").toUpperCase() === "KREDIT" ||
        String(trx?.PAYMENT_METODE || "").toUpperCase() === "KREDIT";
      if (isPiutang) invoicePiutang.add(key);
      const day = date.toISOString().slice(0,10);
      const month = day.slice(0,7);
      daily.set(day,(daily.get(day)||0)+total);
      monthly.set(month,(monthly.get(month)||0)+total);

      if (tanggal === todayLocal) {
        if (!invoiceHari.has(key)) {
          invoiceHari.add(key);
          totalNominalHariIni += total;
        }
        if (tokoMap[toko] && !invoiceHariToko.has(key)) {
          invoiceHariToko.add(key);
          tokoMap[toko].omzetHariIni += total;
          tokoMap[toko].transaksiHariIni += 1;
        }
      }

      if (
        date.getMonth() === currentMonth &&
        date.getFullYear() === currentYear
      ) {
        if (!invoiceBulan.has(key)) {
          invoiceBulan.add(key);
          totalNominalBulanIni += total;
          totalBarangTerjualBulanIni += qty;
        }
        if (tokoMap[toko] && !invoiceBulanToko.has(key)) {
          invoiceBulanToko.add(key);
          tokoMap[toko].omzetBulanIni += total;
          tokoMap[toko].transaksiBulanIni += 1;
        }
      }
    }

    const dataToko = Object.values(tokoMap).sort(
      (a, b) => b.omzetBulanIni - a.omzetBulanIni
    );

    return {
      totalTransaksiHariIni: invoiceHari.size,
      omzetPerHari: Array.from(daily,([tanggal,omzet])=>({tanggal,omzet})).sort((a,b)=>a.tanggal.localeCompare(b.tanggal)),
      omzetPerBulan: Array.from(monthly,([bulan,omzet])=>({bulan,omzet})).sort((a,b)=>a.bulan.localeCompare(b.bulan)),
      totalNominalHariIni,
      totalNominalBulanIni,
      totalBarangTerjualBulanIni,
      totalPiutangAktif: invoicePiutang.size,
      dataToko,
    };
  }, [penjualanList]);
  const {omzetPerHari,omzetPerBulan}=dashboardSummary;
  const totalStockSemuaToko = useMemo(()=>dataTransaksi.reduce((total,row)=>{
    if (!["APPROVED","REFUND"].includes(String(row.STATUS).toUpperCase())) return total;
    const method=String(row.PAYMENT_METODE).toUpperCase();
    const qty=row.IMEI && !["NON-IMEI","NONIMEI","-"].includes(row.IMEI) ? 1 : Math.abs(Number(row.QTY)||0);
    if(["PEMBELIAN","TRANSFER_MASUK","TRANSFER_REJECT","REFUND","RETUR","VOID OPNAME"].includes(method)) return total+qty;
    if(["PENJUALAN","TRANSFER_KELUAR","STOK OPNAME","REJECT"].includes(method)) return total-qty;
    return total;
  },0),[dataTransaksi]);
  const purchases = dataTransaksi.filter(x=>x.PAYMENT_METODE==="PEMBELIAN" && x.STATUS==="Approved");
  const transfers = new Set(dataTransaksi.filter(x=>["TRANSFER_MASUK","TRANSFER_KELUAR"].includes(
    String(x.PAYMENT_METODE || "").toUpperCase())).map(x=>x.NO_SURAT_JALAN).filter(Boolean));
  const number = value => value.toLocaleString("id-ID");
  const money = value => "Rp " + number(value);
  const metrics = [
    ["Penjualan hari ini",money(dashboardSummary.totalNominalHariIni),Banknote,"/sales-report"],
    ["Transaksi hari ini",number(dashboardSummary.totalTransaksiHariIni),Receipt,"/sales-report"],
    ["Penjualan bulan ini",money(dashboardSummary.totalNominalBulanIni),CalendarDays,"/sales-report"],
    ["Terjual bulan ini",number(dashboardSummary.totalBarangTerjualBulanIni)+" unit",Package,"/sales-report"],
    ["Nilai pembelian",money(purchases.reduce((sum,x)=>sum+Number(x.TOTAL||Number(x.QTY||0)*Number(x.HARGA_UNIT||0)),0)),ShoppingCart,"/master-pembelian"],
    ["Stok masuk",number(purchases.reduce((sum,x)=>sum+(x.IMEI ? 1 : Number(x.QTY||0)),0))+" unit",Boxes,"/laporan-summary-pembelian"],
    ["Transfer gudang",number(transfers.size)+" surat jalan",ArrowLeftRight,"/laporan-summary-transfer"],
    ["Piutang aktif",number(dashboardSummary.totalPiutangAktif)+" transaksi",Wallet,"/sales-report"]
  ];
  return (
    <div className="inventory-home">
      <header className="home-heading">
        <div>
          <h1>Dashboard Pusat</h1>
          <p>Semua toko · {new Date().toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</p>
        </div>
        <div className="home-actions">
          <Link to="/stok-opname"><ClipboardCheck size={18}/>Stok Opname</Link>
          <Link to="/transfer-barang"><ArrowLeftRight size={18}/>Transfer Gudang</Link>
        </div>
      </header>
      <div className="home-summary">
        <h2>Ringkasan transaksi</h2>
        <Link to="/inventory-report">Stok semua toko · {number(totalStockSemuaToko)} unit <ArrowUpRight size={16}/></Link>
      </div>
      <div className="home-metrics">
        {metrics.map(([label,value,Icon,to])=>(
          <Link key={label} to={to}>
            <span><Icon size={18}/>{label}<ArrowUpRight size={15}/></span>
            <strong>{value}</strong>
          </Link>
        ))}
      </div>
      {/* MODERN DASHBOARD CHART */}
      {/* ======================================================= */}

      <div className="space-y-6 mt-6">
        {/* =================================================== */}
        {/* ROW 1 */}
        {/* =================================================== */}
        <div className="space-y-6 mt-6">
          {/* ===================================== */}
          {/* PENJUALAN PER TOKO FULL WIDTH */}
          {/* ===================================== */}
          <div
            className="
    bg-white
    border
    border-slate-200
    rounded-2xl
    shadow-sm
    p-5
    w-full
  "
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  Penjualan Per Toko
                </h3>

                <p className="text-sm text-slate-500">
                  Monitoring realtime seluruh toko
                </p>
              </div>

              <div
                className="
        px-3 py-1
        rounded-full
        bg-emerald-100
        text-emerald-700
        text-xs
        font-semibold
      "
              >
                Realtime
              </div>
            </div>

            <div className="max-h-[700px] overflow-auto p-1">
              <CardPenjualanToko dataToko={dashboardSummary.dataToko} />
            </div>
          </div>

          {/* ===================================== */}
          {/* CHART HARIAN + BULANAN */}
          {/* ===================================== */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* HARIAN */}
            <div
              className="
    bg-white
    border
    border-slate-200
    rounded-2xl
    shadow-sm
    p-5
  "
            >
              <div className="mb-4">
                <h3 className="text-xl font-bold text-slate-800">
                  Omzet Harian
                </h3>

                <p className="text-sm text-slate-500">
                  Grafik transaksi harian realtime
                </p>
              </div>

              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={omzetPerHari}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />

                    <XAxis
                      dataKey="tanggal"
                      tick={{
                        fontSize: 10,
                      }}
                    />

                    <YAxis
                      tick={{
                        fontSize: 10,
                      }}
                    />

                    <Tooltip
                      formatter={(v) =>
                        `Rp ${Number(v).toLocaleString("id-ID")}`
                      }
                    />

                    <Line
                      type="monotone"
                      dataKey="omzet"
                      stroke="#3B82F6"
                      strokeWidth={3}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* BULANAN */}
            <div
              className="
    bg-white
    border
    border-slate-200
    rounded-2xl
    shadow-sm
    p-5
  "
            >
              <div className="mb-4">
                <h3 className="text-xl font-bold text-slate-800">
                  Omzet Bulanan
                </h3>

                <p className="text-sm text-slate-500">
                  Statistik omzet bulanan seluruh toko
                </p>
              </div>

              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={omzetPerBulan}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />

                    <XAxis
                      dataKey="bulan"
                      tick={{
                        fontSize: 10,
                      }}
                    />

                    <YAxis
                      tick={{
                        fontSize: 10,
                      }}
                    />

                    <Tooltip
                      formatter={(v) =>
                        `Rp ${Number(v).toLocaleString("id-ID")}`
                      }
                    />

                    <Line
                      type="monotone"
                      dataKey="omzet"
                      stroke="#10B981"
                      strokeWidth={3}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
