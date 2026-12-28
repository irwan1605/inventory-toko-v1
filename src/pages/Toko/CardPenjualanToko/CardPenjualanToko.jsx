import {storeAction} from "../../../services/storeAction";
import {storeScope} from "../../../services/storeScope";
// ============================================================
// CardPenjualanToko.jsx — FINAL FIX 100% (STABIL)
// SINGLE SOURCE OF TRUTH FORM
// ============================================================

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";

import FormUserSection from "./FormUserSection";
import FormItemSection from "./FormItemSection";
import FormPaymentSection from "./FormPaymentSection";

import TablePenjualan from "../../table/TablePenjualan";
import ExportExcelButton from "../../../components/ExportExcelButton";
import CetakInvoicePenjualan from "../../Print/CetakInvoicePenjualan";
import { useLocation } from "react-router-dom";
import { db } from "../../../lib/firebaseClient";
import { commitStoreSale } from "../../../services/storeSale";
import {
  listenPenjualanCached,
  listenStockAllCached,
} from "../../../services/FirebaseCache";

// ================= UTIL =================
const localDate = () => {
  const now = new Date();
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
const genInvoice = () => "INV-" + localDate().replaceAll("-", "") + "-" +
  Date.now().toString(36) + Math.random().toString(36).slice(2,7);

export default function CardPenjualanToko() {
  const navigate = useNavigate();

  const previewRef = useRef(null);

  // ================= USER LOGIN =================
  const userLogin = useMemo(() => {
    try {
      return storeScope() || JSON.parse(localStorage.getItem("user") || localStorage.getItem("userLogin")) || {};
    } catch {
      return {};
    }
  }, []);

  // ================= STATE =================
  const [formUser, setFormUser] = useState(()=>({
    tanggal: localDate(),
    noFaktur: genInvoice(),
    namaPelanggan: "",
    idPelanggan: "",
    noTlpPelanggan: "",
    namaTokoId: "",
    namaToko: "",
    namaSales: "",
    salesTitipan: "",
  }));

  const [items, setItems] = useState([]);
  const [payment, setPayment] = useState({});
  const [penjualanList, setPenjualanList] = useState([]);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const DEV = process.env.NODE_ENV === "development";
  const [printData, setPrintData] = useState(null);
  const [stockRealtime, setStockRealtime] = useState({});
  const location = useLocation();
  const [stockOpnameRows, setStockOpnameRows] = useState([]);

  useEffect(() => {
    const unsub = listenStockAllCached((data = {}) => {
      setStockRealtime(data);

    });

    return () => unsub && unsub();
  }, []);

  useEffect(() => {
    if (!location.state?.fastSale) return;

    const d = location.state.imeiData;

    if (!d?.imei) return;

    setItems([
      {
        id: Date.now(),
        kategoriBarang: d.kategoriBarang,
        namaBrand: d.namaBrand,
        namaBarang: d.namaBarang,
        imei: d.imei,
        imeiList: [d.imei],
        qty: 1,

        isImei: true,

        hargaMap: d.hargaMap || {},
        skemaHarga: "srp",
        hargaAktif: Number(d.hargaMap?.srp || 0),
      },
    ]);
  }, [location.state]);

  // ================= LISTEN TABLE =================
  useEffect(() => {
    const unsub = listenPenjualanCached((rows) =>
      setPenjualanList(Array.isArray(rows) ? rows : [])
    );
    return () => unsub && unsub();
  }, []);

  // ================= TOKO AKTIF =================
  const tokoAktifId = useMemo(() => {
    return formUser.namaTokoId || userLogin?.tokoId || null;
  }, [userLogin, formUser.namaTokoId]);

  useEffect(() => {
    if (!location.state?.fromStockOpname) return;

    const row = location.state.stockData;

    if (!row) return;

    if (row.imei) {
      setItems([
        {
          id: Date.now(),

          kategoriBarang: row.kategoriBarang,

          namaBrand: row.brand,

          namaBarang: row.barang,

          imei: row.imei,

          imeiList: [row.imei],

          qty: 1,

          isImei: true,
        },
      ]);
    }
  }, [location.state]);

  const handlePreview = () => {
    const draftTransaksi = {
      invoice: "PREVIEW",
      toko: formUser.namaToko,
      user: {
        namaSales: formUser.namaSales,
        namaPelanggan: formUser.namaPelanggan,
        idPelanggan: formUser.idPelanggan,
        noTlpPelanggan: formUser.noTlpPelanggan,
      },
      items: items.map((it) => ({
        ...it,
        hargaUnit: it.hargaAktif || 0,
      })),
      payment: payment,
    };

    setPreviewData(draftTransaksi);
    setShowPreview(true);
  };

  // ================= CEK DUPLIKASI IMEI DI FORM =================
  const hasDuplicateImeiInForm = () => {
    const allImei = items
      .filter((i) => i.isImei)
      .flatMap((i) => i.imeiList || [])
      .map((x) => String(x).trim());

    return new Set(allImei).size !== allImei.length;
  };

  // ================= VALIDASI =================
  const validate = () => {
    if (!normalizeTokoId(tokoAktifId)) {
      alert("❌ Penjualan gagal: Toko belum dipilih");
      return false;
    }

    if (!formUser.namaPelanggan) {
      alert("❌ Nama pelanggan wajib diisi");
      return false;
    }

    if (!items.length) {
      alert("❌ Minimal 1 barang harus diinput");
      return false;
    }

    // 🔥 CEK DUPLIKASI IMEI DI FORM
    if (hasDuplicateImeiInForm()) {
      alert(
        "❌ IMEI DUPLIKAT!\nTidak boleh ada IMEI yang sama dalam 1 transaksi"
      );
      return false;
    }

    for (const i of items) {
      if (!i.namaBarang) {
        alert("❌ Nama barang belum lengkap");
        return false;
      }
      if (Number(i.qty || 0) <= 0) {
        alert(`❌ QTY tidak valid (${i.namaBarang})`);
        return false;
      }
    }

    return true;
  };

  const normalizeTokoId = (t) => {
    if (!t) return "";
    if (typeof t === "string") return t;
    if (typeof t === "number") return String(t);
    if (typeof t === "object") {
      return String(t.id || t.tokoId || t.nama || t.namaToko || "");
    }
    return String(t);
  };

  // ================= VALIDASI TAHAP 1 =================
  const isTahap1Valid = useMemo(() => {
    return (
      formUser.tanggal &&
      formUser.noFaktur &&
      formUser.namaPelanggan &&
      formUser.idPelanggan &&
      formUser.noTlpPelanggan &&
      formUser.namaTokoId &&
      formUser.namaSales
    );
  }, [formUser]);

  const handleSubmitPenjualan = useCallback(async () => {
    if (loading || submitting) return;
    if (!validate()) return;

    const sisa = Number(payment?.sisaBayar || 0);
    if (sisa > 0) {
      alert("❌ Pembayaran belum lengkap");
      return;
    }
    if (DEV) {
    console.log("PAYMENT:", payment);
    }
    const tokoIdFix = normalizeTokoId(tokoAktifId);

    if (!tokoIdFix || tokoIdFix === "[object Object]") {
      alert("❌ ID TOKO INVALID\nSilahkan logout & login ulang");
      return;
    }

    try {
      setSubmitting(true);
      const transaksi = {

        invoice: formUser.noFaktur,
        createdBy: userLogin.uid || userLogin.username || "",
        tanggal: formUser.tanggal,
        toko: formUser.namaToko,
        tokoId: tokoIdFix,

        user: {
          namaPelanggan: formUser.namaPelanggan,
          idPelanggan: formUser.idPelanggan,
          noTlpPelanggan: formUser.noTlpPelanggan,
          namaSales: formUser.namaSales,
        },

        payment: { ...payment },
        statusPembayaran: "OK",
        createdAt: Date.now(),

        items: items.map((item) => ({
          isImei: Boolean(item.isImei || item.imeiList?.length),
          kategoriBarang: item.kategoriBarang || "",
          namaBrand: item.namaBrand,
          namaBarang: item.namaBarang,
          qty: Number(item.qty || 0),
          imeiList: item.imeiList || [],
          skemaHarga: item.skemaHarga || "",
          hargaAktif: Number(item.hargaAktif || 0),
        })),
      };
      const result = storeScope()?await storeAction("sale",transaksi):await commitStoreSale(db, transaksi);
      alert(result.detailPending
        ? "Penjualan tersimpan. Detail IMEI dan audit belum tersinkron. Jangan kirim ulang."
        : "Penjualan berhasil");
      /* =================================================
         7️⃣ RESET
      ================================================= */
      setItems([]);
      setPayment({});
      setFormUser((p) => ({
        ...p,
        noFaktur: genInvoice(),
        namaPelanggan: "",
        idPelanggan: "",
        noTlpPelanggan: "",
      }));
    } catch (e) {
      alert("❌ Penjualan gagal: " + e.message);
    } finally {
      setSubmitting(false);
    }
  }, [items, formUser, payment, tokoAktifId, loading, submitting, userLogin]);

  // ================= VALIDASI TAHAP 2 =================
  const isTahap2Valid = useMemo(() => {
    if (!Array.isArray(items) || items.length === 0) return false;

    return items.every((item) => {
      if (!item.namaBarang) return false;

      // IMEI wajib kalau barang IMEI
      if (item.isImei && (!item.imeiList || item.imeiList.length === 0))
        return false;

      // QTY wajib
      if (!item.qty || item.qty <= 0) return false;

      // 🔥 HARGA:
      // - IMEI → wajib > 0
      // - NON IMEI (ACCESSORIES) → BOLEH 0
      if (item.isImei && (!item.hargaAktif || item.hargaAktif <= 0))
        return false;

      return true;
    });
  }, [items]);

  // ================= TOTAL =================
  const totalPenjualan = useMemo(() => {
    return items.reduce((sum, item) => sum + item.qty * item.hargaAktif, 0);
  }, [items]);

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-xl font-bold">FORM PENJUALAN</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl shadow-lg p-5">
          <FormUserSection value={formUser} onChange={setFormUser} />
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-5">
          <h2 className="font-bold mb-2">TAHAP 2 - 📦 INPUT BARANG</h2>
          <FormItemSection
            value={items}
            onChange={setItems}
            tokoLogin={formUser.namaToko}
            allowManual={true}
            tahap1Valid={isTahap1Valid} // ⬅️ WAJIB
            stockRealtime={stockRealtime}
            stockOpnameRows={stockOpnameRows}
          />
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-5">
          <h2 className="font-bold mb-2"> TAHAP 3 - 💳 PEMBAYARAN</h2>
          <FormPaymentSection
            disabled={!isTahap2Valid}
            totalBarang={totalPenjualan}
            value={payment}
            onChange={setPayment}
          />

          <div className="flex gap-3 mt-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handlePreview}
                className="px-4 py-2 bg-blue-500 text-white rounded"
              >
                👁 Preview
              </button>

              <button
                disabled={submitting} onClick={handleSubmitPenjualan}
                className="px-4 py-2 bg-green-600 text-white rounded"
              >
                💾 Submit Penjualan
              </button>
            </div>
          </div>
        </div>
      </div>

      {showPreview && previewData && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-center items-center">
          <div className="bg-white rounded-xl shadow-xl max-w-5xl w-full max-h-[90vh] overflow-auto">
            <CetakInvoicePenjualan
              transaksi={previewData}
              onClose={() => setShowPreview(false)}
              mode="preview"
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-lg p-5">
        <div className="flex justify-between items-center mb-3">
          <TablePenjualan data={penjualanList} />
        </div>
      </div>
    </div>
  );
}
