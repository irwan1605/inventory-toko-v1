import { saleCatalog } from "../../../utils/saleCatalog";
import { catalogOptions } from "../../../utils/catalogOptions";
// ===================================================
// FormItemSection.jsx — FINAL FIX 100% (STABIL)
// Tahap 2 | INPUT BARANG | IMEI + NON IMEI + BUNDLING
// ===================================================

import React, { useEffect, useMemo, useState } from "react";
import {
  listenMasterBarang,
  listenMasterKategoriBarang,
  unlockImeiRealtime,
  listenTransferBarangMasuk,
  lockImeiRealtime,
} from "../../../services/FirebaseService";
import { listenAllTransaksiCached } from "../../../services/FirebaseCache";
import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { buildFinalNonImeiStock } from "../../../features/FiturPenjualan/nonImeiStock/buildFinalNonImeiStock";
import { buildFinalImeiStock } from "../../../features/FiturPenjualan/ImeiStock/buildFinalImeiStock";
import { filterRefundSoldRows } from "../../../features/Refund/BarangRefund";
import { buildRefundSoldSet } from "../../../features/Refund/BarangRefund";

/* ================= KONSTANTA ================= */
const KATEGORI_IMEI = ["MOTOR LISTRIK", "SEPEDA LISTRIK", "HANDPHONE"];
const isImeiKategori = (kat) =>
  KATEGORI_IMEI.includes((kat || "").toUpperCase());

const normalize = (v) =>
  String(v || "")
    .toUpperCase()
    .trim();

export default function FormItemSection({
  value,

  onChange,

  tokoLogin,

  allowManual,

  stockRealtime,

  stockOpnameRows = [],

  tahap1Valid,
}) {
  const items = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const safeOnChange = useCallback(
    (v) => typeof onChange === "function" && onChange(v),
    [onChange]
  );

  const [masterBarang, setMasterBarang] = useState([]);
  const [masterKategori, setMasterKategori] = useState([]);
  const [allTransaksi, setAllTransaksi] = useState([]);
  const [imeiKeyword, setImeiKeyword] = useState("");
  const [stokToko, setStokToko] = useState([]);
  const [editIndex, setEditIndex] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const DEV = process.env.NODE_ENV === "development";
const [stockSearch, setStockSearch] = useState("");

const [selectedKategori, setSelectedKategori] = useState("");

const [selectedBrand, setSelectedBrand] = useState("");

  // ======================================
  // STOCK FINAL DARI STOCK OPNAME
  // ======================================

  const availableStock = useMemo(() => {
    return stockOpnameRows.filter((row) => {
      if (Number(row.qty) <= 0) return false;

      if (normalize(row.toko) !== normalize(tokoLogin)) {
        return false;
      }

      return true;
    });
  }, [stockOpnameRows, tokoLogin]);

  const availableImei = useMemo(() => {
    return availableStock.filter((r) => r.imei);
  }, [availableStock]);

  const availableSku = useMemo(() => {
    return availableStock.filter((r) => !r.imei);
  }, [availableStock]);

  // ======================================
// FINAL STOCK YANG AKAN DITAMPILKAN
// DI MODAL AMBIL STOCK TOKO
// ======================================

const finalAvailableStock = useMemo(() => {

  const rows = [...availableStock];

  return rows
      .filter(x => Number(x.qty || 0) > 0)
      .filter(x => normalize(x.toko) === normalize(tokoLogin))
      .sort((a, b) =>
          String(a.barang || "")
              .localeCompare(String(b.barang || ""))
      );

}, [
  availableStock,
  tokoLogin
]);

  const finalImeiStock = useMemo(() => {
    return buildFinalImeiStock({
      transaksi: allTransaksi,
    });
  }, [allTransaksi]);

  const refundSoldSet = useMemo(() => {
    return buildRefundSoldSet(allTransaksi);
  }, [allTransaksi]);

  const soldImeiSet = useMemo(() => {
    const set = new Set();

    allTransaksi.forEach((t) => {
      const imei = String(t.IMEI || "").trim();

      if (!imei) return;

      const metode = String(t.PAYMENT_METODE || "").toUpperCase();

      const status = String(t.STATUS || "").toUpperCase();

      // PENJUALAN APPROVED = TERJUAL
      if (metode === "PENJUALAN" && status === "APPROVED") {
        set.add(imei);
      }

      // REFUND = KEMBALI AKTIF
      if (metode === "REFUND" && ["APPROVED", "REFUND"].includes(status)) {
        set.delete(imei);
      }
    });

    return set;
  }, [allTransaksi]);

  /* ================= HELPER CEK TOKO DARI TRANSFER ================= */
  const findTokoByTransfer = (imei) => {
    const tf = stokToko.find(
      (s) => String(s.imei).trim() === String(imei).trim()
    );

    return tf?.toko || null;
  };

  /* ================= HELPER CEK TOKO DARI PEMBELIAN ================= */
  const findTokoByImei = (imei, transaksiList = []) => {
    if (!imei) return null;

    const trx = transaksiList.find(
      (t) =>
        String(t.IMEI || "").trim() === String(imei).trim() &&
        String(t.STATUS || "").toUpperCase() === "APPROVED" &&
        (String(t.PAYMENT_METODE || "").toUpperCase() === "PEMBELIAN" ||
          String(t.tipe || "").toUpperCase() === "PEMBELIAN" ||
          String(t.jenis || "").toUpperCase() === "PEMBELIAN")
    );

    return trx?.NAMA_TOKO || null;
  };

  const location = useLocation();

  const userLogin = JSON.parse(localStorage.getItem("userLogin") || "{}");

  const TOKO_AKTIF =
    userLogin.toko === "7"
      ? "METLAND 2"
      : userLogin.toko === "6"
      ? "METLAND 1"
      : userLogin.toko === "1"
      ? "CILANGKAP PUSAT"
      : "";

  useEffect(() => {
    if (!location?.state?.fastSale) return;

    const d = location.state.imeiData;
    if (!d) return;

    // Safety check toko
    if (
      String(d.toko || "").toUpperCase() !==
      String(TOKO_AKTIF || "").toUpperCase()
    ) {
      alert("❌ Stok bukan milik toko ini");
      return;
    }

    safeOnChange([
      {
        id: Date.now(),
        kategoriBarang: d.kategoriBarang,
        namaBrand: d.namaBrand,
        namaBarang: d.namaBarang,
        imei: d.imei,
        imeiList: [d.imei],
        qty: 1,
        hargaMap: d.hargaMap,
        skemaHarga: "srp",
        hargaAktif: d.hargaMap?.srp || 0,
        isImei: true,
      },
    ]);
  }, [location, safeOnChange]);

  useEffect(() => {
    if (!location?.state?.fastSale) return;

    const d = location.state.imeiData;
    if (!d) return;

    // VALIDASI TOKO
    if (d.toko && d.toko !== TOKO_AKTIF) {
      alert("❌ Stok bukan milik toko ini");
      return;
    }

    safeOnChange([
      {
        id: Date.now(),
        kategoriBarang: d.kategoriBarang,
        namaBrand: d.namaBrand,
        namaBarang: d.namaBarang,
        imei: d.imei,
        imeiList: [d.imei],
        qty: 1,
        hargaMap: d.hargaMap,
        skemaHarga: "srp",
        hargaAktif: d.hargaMap?.srp || 0,
        isImei: true,
      },
    ]);
  }, [location, safeOnChange]);

  useEffect(() => {
    if (!location?.state?.fastSale) return;

    const d = location.state.imeiData;
    if (!d) return;

    if (d.toko && d.toko !== TOKO_AKTIF) {
      alert("❌ Stok bukan milik toko ini");
      return;
    }

    safeOnChange([
      {
        id: Date.now(),
        kategoriBarang: d.kategoriBarang,
        namaBrand: d.namaBrand,
        namaBarang: d.namaBarang,
        imei: d.imei,
        imeiList: [d.imei],
        qty: 1,
        hargaMap: d.hargaMap,
        skemaHarga: "srp",
        hargaAktif: d.hargaMap?.srp || 0,
        isImei: true,
      },
    ]);
  }, [location, safeOnChange]);

  /* ================= LOAD MASTER ================= */
  useEffect(() => {
    const u1 = listenMasterBarang(setMasterBarang);
    const u2 = listenMasterKategoriBarang(setMasterKategori);
    return () => {
      u1 && u1();
      u2 && u2();
    };
  }, []);

  /* ================= LOAD DETAIL STOK TOKO ================= */
  /* ================= LOAD IMEI HASIL TRANSFER ================= */
  useEffect(() => {
    if (!tokoLogin) return;

    const unsub = listenTransferBarangMasuk(tokoLogin, (rows) => {
      setStokToko(Array.isArray(rows) ? rows : []);
    });

    return () => unsub && unsub();
  }, [tokoLogin]);

  useEffect(() => {
    const handleLeave = () => {
      items.forEach((it) => {
        it.imeiList?.forEach((im) => {
          unlockImeiRealtime(im, userLogin.uid || userLogin.username);
        });
      });
    };

    window.addEventListener("beforeunload", handleLeave);

    return () => {
      handleLeave();
      window.removeEventListener("beforeunload", handleLeave);
    };
  }, [items, tokoLogin]);

  useEffect(() => {
    const timer = setTimeout(() => {
      items.forEach((it) => {
        it.imeiList?.forEach((im) => {
          unlockImeiRealtime(im, userLogin.uid || userLogin.username);
        });
      });
    }, 5 * 60 * 1000); // 5 menit

    return () => clearTimeout(timer);
  }, [items, tokoLogin]);

  useEffect(() => listenAllTransaksiCached(setAllTransaksi), []);

  useEffect(() => {
    if (!tahap1Valid) return;

    // FAST SALE
    if (items.length === 1 && items[0].imeiList?.length === 1) {
      return;
    }

    // AUTO CREATE FORM
    if (allowManual && items.length === 0) {
      setEditIndex(null);
      setShowTable(false);
      safeOnChange([
        {
          id: Date.now(),
          kategoriBarang: "",
          namaBrand: "",
          namaBarang: "",
          imei: "",
          imeiList: [],
          qty: 0,
          hargaAktif: 0,
          isImei: false,
        },
      ]);
    }
  }, [tahap1Valid, allowManual, items, safeOnChange]);

  // list master barang (hasil listener)

  // ambil dari firebase
  useEffect(() => {
    const unsub = listenMasterBarang((rows) => {
      setMasterBarang(Array.isArray(rows) ? rows : []);
    });
    return () => unsub && unsub();
  }, []);

  /* ================= HELPERS ================= */
  const getStockByToko = (namaBarang) => {
    if (!namaBarang) return 0;
    return stockRealtime?.barang?.[namaBarang] || 0;
  };

  const updateItem = (index, updated) => {
    const newItems = items.map((item, i) =>
      i === index
        ? {
            ...item,
            ...updated,
          }
        : item
    );

    safeOnChange(newItems);
  };

  const handleShowTable = () => {
    if (!showTable || editIndex !== null) {
      const current = items[editIndex ?? (items.length - 1)];
      if (!current?.namaBarang || !current.qty || (current.isImei && !current.imeiList?.length)) {
        alert("Lengkapi barang, jumlah dan IMEI bila diperlukan.");
        return;
      }
      setShowTable(true);
      setEditIndex(null);
      return;
    }

    const last = items[items.length - 1];

    if (!last) {
      safeOnChange([
        {
          id: Date.now(),
          kategoriBarang: "",
          namaBrand: "",
          namaBarang: "",
          imei: "",
          imeiList: [],
          qty: 0,
          hargaAktif: 0,
          isImei: false,
        },
      ]);
      return;
    }

    // ================= VALIDASI =================
    if (!last.namaBarang) {
      alert("⚠ Pilih barang dulu");
      return;
    }

    if (last.isImei && (!last.imeiList || last.imeiList.length === 0)) {
      alert("⚠ IMEI wajib diisi");
      return;
    }

    if (!last.isImei && (!last.qty || last.qty < 1)) {
      alert("⚠ Qty tidak valid");
      return;
    }

    // ================= TAMBAH ITEM BARU =================
    const newItem = {
      id: Date.now(),

      kategoriBarang: "",

      namaBrand: "",

      namaBarang: "",

      imei: "",

      imeiList: [],

      qty: 0,

      hargaAktif: 0,

      skemaHarga: "srp",

      hargaMap: {
        srp: 0,
        grosir: 0,
        reseller: 0,
      },

      isImei: false,
    };

    safeOnChange([...items, newItem]);
    setEditIndex(items.length); // langsung edit baris baru
  };

  const handleEdit = (index) => {
    setEditIndex(index);
  };

  const handleDelete = (index) => {
    const item = items[index];

    // unlock IMEI jika ada
    item?.imeiList?.forEach((im) =>
      unlockImeiRealtime(im, userLogin.uid || userLogin.username)
    );

    const newItems = items.filter((_, i) => i !== index);
    safeOnChange(newItems);

    if (newItems.length === 0) {
      setShowTable(false);
    }
  };

  const catalog = useMemo(() => saleCatalog(masterBarang, allTransaksi, tokoLogin),
    [masterBarang, allTransaksi, tokoLogin]);
  const kategoriList = useMemo(() => catalogOptions(masterKategori, [
    ...masterBarang, ...catalog
  ]).categories, [masterKategori, masterBarang, catalog]);

  const barangList = (kategori, brand) => {
    const finalMap = {};

    // =====================================
    // 🔥 AMBIL DARI STOCK FINAL TOKO
    // =====================================
    Object.entries(stockDetailFinal || {}).forEach(([key, qty]) => {
      // =====================================
      // 🔥 STOCK HABIS
      // =====================================
      if (Number(qty || 0) <= 0) {
        return;
      }

      const [brandStock, namaBarangStock] = String(key).split("|");

      // =====================================
      // 🔥 FILTER BRAND
      // =====================================
      if (normalize(brandStock) !== normalize(brand)) {
        return;
      }

      // =====================================
      // 🔥 CARI MASTER
      // =====================================
      const barangMaster = masterBarang.find((b) => {
        const namaMaster = String(b.namaBarang || b.barang || "")
          .trim()
          .toUpperCase();

        const namaStock = String(namaBarangStock || "")
          .trim()
          .toUpperCase();

        return namaMaster === namaStock;
      });

      // =====================================
      // 🔥 FALLBACK MANUAL
      // =====================================
      const fallbackBarang = {
        kategoriBarang: kategori || "ACCESSORIES",

        namaBrand: brandStock || brand || "",

        namaBarang: namaBarangStock || "",

        harga: {
          srp: 0,
          grosir: 0,
          reseller: 0,
        },
      };

      // =====================================
      // 🔥 FINAL BARANG
      // =====================================
      const barangFix = barangMaster || fallbackBarang;

      // =====================================
      // 🔥 FILTER KATEGORI
      // =====================================
      if (
        normalize(barangFix?.kategoriBarang || kategori) !== normalize(kategori)
      ) {
        return;
      }

      // =====================================
      // 🔥 FINAL KEY
      // =====================================
      const finalKey = `${normalize(brandStock)}|${normalize(namaBarangStock)}`;

      // =====================================
      // 🔥 NO DUPLICATE
      // =====================================
      if (finalMap[finalKey]) {
        return;
      }

      finalMap[finalKey] = {
        ...barangMaster,

        namaBrand: brandStock,

        namaBarang: namaBarangStock,

        stok: Number(qty || 0),
      };
    });

    return Object.values(finalMap).sort((a, b) =>
      String(a.namaBarang).localeCompare(String(b.namaBarang))
    );
  };

  /* ================= IMEI BY BARANG ================= */
  /* ================= IMEI BY BARANG ================= */
  const imeiByBarang = useMemo(() => {
    if (!tokoLogin) return [];

    return [
      ...new Set(
        stokToko
          .filter((s) => {
            const imei = String(s.imei || "").trim();

            if (!imei) return false;

            // barang harus sama
            if (
              String(s.namaBarang || s.NAMA_BARANG || "").toUpperCase() !==
              String(items[0]?.namaBarang || "").toUpperCase()
            ) {
              return false;
            }

            // =====================================
            // 🔥 HARUS MASIH ADA DI DETAIL STOK TOKO
            // =====================================
            const final = finalImeiStock?.[imei];

            if (final?.available !== true) {
              return false;
            }

            // =====================================
            // 🔥 SUDAH TERJUAL TIDAK BOLEH MUNCUL
            // =====================================
            if (soldImeiSet.has(imei)) {
              return false;
            }

            return true;
          })
          .map((s) => String(s.imei).trim())
      ),
    ];
  }, [stokToko, finalImeiStock, soldImeiSet, tokoLogin, items]);

  const handleTambahBarang = () => {
    // validasi minimal
    const last = items[items.length - 1];

    if (!last) {
      alert("⚠ Isi barang terlebih dahulu");
      return;
    }

    if (!last.namaBarang) {
      alert("⚠ Pilih barang dulu");
      return;
    }

    if (last.isImei && (!last.imeiList || last.imeiList.length === 0)) {
      alert("⚠ IMEI wajib diisi");
      return;
    }

    if (!last.isImei && (!last.qty || last.qty < 1)) {
      alert("⚠ Qty tidak valid");
      return;
    }

    // CLONE agar aman (atomic)
    const newItem = {
      ...last,
      id: Date.now(),
    };

    // push ke penjualan
    safeOnChange([...items, newItem]);
  };

  const findBarangByImei = (imei) => {
    // cari dari transaksi pembelian
    const trx = allTransaksi.find(
      (t) =>
        String(t.IMEI || "").trim() === imei &&
        String(t.NAMA_TOKO || "").toUpperCase() ===
          String(tokoLogin || "").toUpperCase()
    );

    // =====================================
    // 🔥 FALLBACK TRANSFER BARANG
    // =====================================
    if (!trx) {
      return findBarangByTransfer(imei);
    }

    if (!trx) return null;

    // mapping ke master barang
    const barang = masterBarang.find(
      (b) =>
        String(b.namaBarang || "").toUpperCase() ===
        String(trx.NAMA_BARANG || "").toUpperCase()
    );

    if (!barang) return null;

    return {
      kategoriBarang: barang.kategoriBarang,
      namaBrand: barang.namaBrand || barang.brand,
      namaBarang: barang.namaBarang,
      hargaMap: barang.harga || {},
    };
  };

  /* ================= IMEI DARI TRANSFER BARANG ================= */
  const findBarangByTransfer = (imei) => {
    // =====================================
    // 🔥 CARI DATA TRANSFER
    // =====================================
    const row = stokToko.find(
      (s) => String(s.imei || "").trim() === String(imei || "").trim()
    );

    // =====================================
    // 🔥 JIKA TIDAK ADA
    // =====================================
    if (!row) return null;

    // =====================================
    // 🔥 SUPPORT MULTI FIELD
    // =====================================
    const namaBarang = row.namaBarang || row.barang || row.NAMA_BARANG || "";

    const namaBrand = row.namaBrand || row.brand || row.NAMA_BRAND || "";

    // =====================================
    // 🔥 AMBIL HARGA DARI TRANSFER
    // =====================================
    const hargaSRP =
      Number(
        row.hargaSRP ||
          row.hargaJual ||
          row.harga ||
          row.srp ||
          row.HARGA_SRP ||
          0
      ) || 0;

    const hargaGrosir =
      Number(row.hargaGrosir || row.grosir || row.HARGA_GROSIR || hargaSRP) ||
      hargaSRP;

    const hargaReseller =
      Number(
        row.hargaReseller || row.reseller || row.HARGA_RESELLER || hargaSRP
      ) || hargaSRP;

    // =====================================
    // 🔥 CARI MASTER BARANG
    // =====================================
    const barang = masterBarang.find(
      (b) =>
        String(b.namaBarang || "")
          .toUpperCase()
          .trim() ===
        String(namaBarang || "")
          .toUpperCase()
          .trim()
    );

    // =====================================
    // 🔥 FALLBACK MANUAL
    // =====================================
    if (!barang) {
      return {
        kategoriBarang: "HANDPHONE",

        namaBrand: namaBrand,

        namaBarang: namaBarang,

        hargaMap: {
          srp: hargaSRP,
          grosir: hargaGrosir,
          reseller: hargaReseller,
        },

        fromTransfer: true,
      };
    }

    // =====================================
    // 🔥 SUCCESS
    // =====================================
    return {
      kategoriBarang: barang.kategoriBarang || "HANDPHONE",

      namaBrand: barang.namaBrand || barang.brand || namaBrand,

      namaBarang: barang.namaBarang || namaBarang,

      // =====================================
      // 🔥 PRIORITAS HARGA
      // 1. MASTER BARANG
      // 2. DATA TRANSFER
      // =====================================
      hargaMap:
        barang.harga && Object.keys(barang.harga || {}).length > 0
          ? {
              srp:
                Number(barang.harga?.srp || barang.harga?.SRP || hargaSRP) ||
                hargaSRP,

              grosir:
                Number(
                  barang.harga?.grosir || barang.harga?.GROSIR || hargaGrosir
                ) || hargaGrosir,

              reseller:
                Number(
                  barang.harga?.reseller ||
                    barang.harga?.RESELLER ||
                    hargaReseller
                ) || hargaReseller,
            }
          : {
              srp: hargaSRP,
              grosir: hargaGrosir,
              reseller: hargaReseller,
            },

      fromTransfer: true,
    };
  };

  /* ================= IMEI DARI DETAIL STOK TOKO ================= */
  const findBarangByDetailStok = (imei) => {
    if (!imei) return null;

    const stok = stokToko.find(
      (s) =>
        String(s.imei || "").trim() === String(imei).trim() &&
        String(s.status || "").toUpperCase() === "AVAILABLE"
    );

    if (!stok) return null;

    const barang = masterBarang.find(
      (b) =>
        String(b.namaBarang || "").toUpperCase() ===
        String(stok.namaBarang || "").toUpperCase()
    );

    if (!barang) return null;

    return {
      kategoriBarang: barang.kategoriBarang,
      namaBrand: barang.namaBrand || barang.brand,
      namaBarang: barang.namaBarang,
      hargaMap: barang.harga || {},
      fromTransfer: true,
    };
  };

  /* ==============================
   🔥 STOK NON IMEI MILIK TOKO
============================== */
  const stokNonImeiToko = useMemo(() => {
    if (!tokoLogin) return {};

    const map = {};

    Object.entries(stockRealtime?.barang || {}).forEach(([namaBarang, qty]) => {
      if (!qty || qty <= 0) return;

      // cari di master barang
      const barang = masterBarang.find(
        (b) =>
          String(b.namaBarang || "").toUpperCase() ===
          String(namaBarang || "").toUpperCase()
      );

      if (!barang) return;

      map[namaBarang] = qty;
    });

    return map;
  }, [stockRealtime, tokoLogin, masterBarang]);

  /* =====================================================
   🔥 GLOBAL STOCK MAP (100% STOCK OPNAME SYNC)
   IMEI + NON IMEI
===================================================== */
  const globalStockMap = useMemo(() => {
    if (!tokoLogin) return {};

    const map = {};

    allTransaksi.forEach((t) => {
      if (!t) return;
      const status = normalize(t.STATUS);

      if (!["APPROVED", "REFUND"].includes(status)) {
        return;
      }
      if (
        String(t.NAMA_TOKO || "").toUpperCase() !==
        String(tokoLogin || "").toUpperCase()
      )
        return;

      const metode = String(t.PAYMENT_METODE || "").toUpperCase();
      const isImei = !!t.IMEI;

      // ================= IMEI =================
      if (isImei) {
        const imei = String(t.IMEI).trim();

        if (!map[imei]) {
          map[imei] = { type: "IMEI", available: false };
        }

        if (["PEMBELIAN", "TRANSFER_MASUK", "REFUND"].includes(metode)) {
          map[imei].available = true;
        }

        const trxRefund = allTransaksi.find(
          (x) =>
            String(x.IMEI || "").trim() === String(imei).trim() &&
            (x.READY_RESALE === true ||
              String(x.statusRefund || x.PAYMENT_METODE || "").toUpperCase() ===
                "READY_RESALE")
        );

        if (["PENJUALAN", "TRANSFER_KELUAR"].includes(metode) && !trxRefund) {
          map[imei].available = false;
        }
      }

      // ================= NON IMEI =================
      if (!isImei) {
        const key =
          `${normalize(t.NAMA_BRAND || t.namaBrand)}|` +
          `${normalize(t.NAMA_BARANG || t.namaBarang)}`;

        if (!map[key]) {
          map[key] = { type: "NON_IMEI", qty: 0 };
        }

        const qty = Number(t.QTY || 0);

        if (["PEMBELIAN", "TRANSFER_MASUK", "REFUND"].includes(metode)) {
          map[key].qty += qty;
        }

        if (["PENJUALAN", "TRANSFER_KELUAR"].includes(metode)) {
          map[key].qty -= qty;
        }
      }
    });

    return map;
  }, [allTransaksi, tokoLogin]);

  /* =========================================
🔥 FINAL STOCK (DETAIL + OPNAME SYNC)
========================================= */
  const stockFinalToko = useMemo(() => {
    if (!tokoLogin) return {};

    const map = {};

    // =========================
    // 🔥 1. BASE DARI TRANSAKSI (SUDAH ADA)
    // =========================
    Object.entries(globalStockMap).forEach(([key, val]) => {
      if (val.type === "NON_IMEI") {
        map[key] = (map[key] || 0) + val.qty;
      }

      if (val.type === "IMEI" && val.available) {
        const trx = allTransaksi.find(
          (t) =>
            String(t.IMEI || "").trim() === key &&
            String(t.NAMA_TOKO || "").toUpperCase() ===
              String(tokoLogin).toUpperCase()
        );

        if (!trx) return;

        const k = `${trx.NAMA_BRAND}|${trx.NAMA_BARANG}`;
        map[k] = (map[k] || 0) + 1;
      }
    });

    // =========================
    // 🔥 2. TAMBAHAN DARI TRANSFER
    // =========================
    stokToko.forEach((s) => {
      // =====================================
      // 🔥 SKIP BARANG SUDAH TERJUAL
      // =====================================
      const imei = String(s.imei || "").trim();

      const trxRefund = allTransaksi.find(
        (t) =>
          String(t.IMEI || "").trim() === String(imei).trim() &&
          ["REFUND", "READY_RESALE"].includes(
            String(t.PAYMENT_METODE || t.statusRefund || "").toUpperCase()
          ) &&
          String(t.STATUS || "").toUpperCase() === "APPROVED"
      );

      if (stockRealtime?.soldImei?.[imei] && !trxRefund) {
        return;
      }

      // =====================================
      // 🔥 HANYA AVAILABLE
      // =====================================
      if (String(s.status || "AVAILABLE").toUpperCase() !== "AVAILABLE") {
        return;
      }

      const k = `${s.namaBrand}|${s.namaBarang}`;

      map[k] = (map[k] || 0) + 1;
    });

    // =========================
    // 🔥 3. TAMBAHAN DARI STOCK OPNAME
    // =========================
    allTransaksi.forEach((t) => {
      if (
        String(t.PAYMENT_METODE).toUpperCase() === "STOK OPNAME" &&
        String(t.STATUS).toUpperCase() === "APPROVED" &&
        String(t.NAMA_TOKO).toUpperCase() === String(tokoLogin).toUpperCase()
      ) {
        const key = t.IMEI
          ? `${t.NAMA_BRAND}|${t.NAMA_BARANG}`
          : `${t.NAMA_BRAND}|${t.NAMA_BARANG}`;

        map[key] = Number(t.QTY || 0);
      }
    });

    return map;
  }, [globalStockMap, stokToko, allTransaksi, tokoLogin]);

  const nonImeiStockMap = useMemo(() => {
    const map = {};

    Object.entries(globalStockMap).forEach(([key, val]) => {
      if (val.type === "NON_IMEI" && val.qty > 0) {
        map[key] = val.qty;
      }
    });

    return map;
  }, [globalStockMap]);

  /* ================= NON IMEI STOCK FILTER ================= */
  const nonImeiStockList = useMemo(() => {
    return Object.keys(nonImeiStockMap);
  }, [nonImeiStockMap]);

  const grandTotal = useMemo(() => {
    return items.reduce((total, item) => {
      const harga = Number(item.hargaAktif || 0);
      const qty = Number(item.qty || 0);
      return total + harga * qty;
    }, 0);
  }, [items]);

  // =====================================
  // 🔥 FINAL NON IMEI STOCK
  // REFUND + REJECT + TRANSFER SYNC
  // =====================================
  const finalNonImeiStock = useMemo(() => {
    return buildFinalNonImeiStock({
      transaksi: allTransaksi,

      toko: tokoLogin,
    });
  }, [allTransaksi, tokoLogin]);

  const stockGabunganToko = useMemo(() => {
    if (!tokoLogin) return {};

    const map = {};
    const imeiTracker = new Set();

    // =========================
    // 🔥 1. DATA DARI TRANSAKSI
    // =========================
    allTransaksi.forEach((t) => {
      if (!t) return;

      const status = String(t.STATUS || "").toUpperCase();
      if (!["APPROVED", "REFUND"].includes(status)) return;

      const metode = String(t.PAYMENT_METODE || "").toUpperCase();

      const toko = t.NAMA_TOKO || t.toko || t.tokoPengirim || t.ke;

      if (
        String(toko || "")
          .toUpperCase()
          .trim() !==
        String(tokoLogin || "")
          .toUpperCase()
          .trim()
      ) {
        return;
      }

      const key = `${normalize(t.NAMA_BRAND)}|${normalize(t.NAMA_BARANG)}`;

      // ================= IMEI =================
      if (t.IMEI) {
        const imei = String(t.IMEI).trim();

        if (!map[key]) {
          map[key] = 0;
        }

        // =====================================
        // 🔥 STOCK MASUK IMEI
        // =====================================
        if (
          ["PEMBELIAN", "TRANSFER_MASUK", "REFUND", "VOID OPNAME"].includes(
            metode
          )
        ) {
          if (!imeiTracker.has(imei)) {
            map[key] += 1;
            imeiTracker.add(imei);
          }
        }

        // =====================================
        // 🔥 STOCK KELUAR IMEI
        // =====================================
        if (["PENJUALAN", "TRANSFER_KELUAR", "STOK OPNAME"].includes(metode)) {
          if (imeiTracker.has(imei)) {
            map[key] -= 1;
            imeiTracker.delete(imei);
          }
        }

        return;
      }

      // ================= NON IMEI =================
      const qty = Number(t.QTY || 0);

      if (!map[key]) map[key] = 0;

      // =====================================
      // 🔥 STOCK MASUK
      // =====================================
      if (
        ["PEMBELIAN", "TRANSFER_MASUK", "REFUND", "VOID OPNAME"].includes(
          metode
        )
      ) {
        map[key] += qty;
      }

      // =====================================
      // 🔥 STOCK KELUAR
      // =====================================
      if (["PENJUALAN", "TRANSFER_KELUAR", "STOK OPNAME"].includes(metode)) {
        map[key] -= qty;
      }

      // REFUND DETAIL
      if (t.statusPembayaran === "REFUND" && Array.isArray(t.items)) {
        t.items.forEach((it) => {
          if (it.imeiList?.length) return;

          const k = `${normalize(it.namaBrand)}|${normalize(it.namaBarang)}`;

          if (!map[k]) map[k] = 0;

          map[k] += Number(it.qty || 0);
        });
      }
    });

    // =========================
    // 🔥 2. DATA DARI TRANSFER (FIX DI SINI)
    // =========================
    stokToko.forEach((tf) => {
      if (!tf) return;

      if (
        String(tf.ke || "")
          .toUpperCase()
          .trim() !==
        String(tokoLogin || "")
          .toUpperCase()
          .trim()
      ) {
        return;
      }

      // =====================================
      // 🔥 SKIP IMEI SUDAH TERJUAL
      // =====================================
      if (tf.imei && stockRealtime?.soldImei?.[String(tf.imei).trim()]) {
        return;
      }

      const key =
        `${normalize(tf.namaBrand || tf.brand || tf.NAMA_BRAND)}|` +
        `${normalize(tf.namaBarang || tf.barang || tf.NAMA_BARANG)}`;

      if (!map[key]) map[key] = 0;

      map[key] += Number(tf.qty || tf.QTY || 1);
    });

    return Object.fromEntries(
      Object.entries(map).filter(([, qty]) => Number(qty || 0) > 0)
    );
  }, [allTransaksi, tokoLogin, stokToko]);

  /* =========================================
🔥 UNIVERSAL FINAL STOCK
IMEI + NON IMEI
PEMBELIAN + TRANSFER + REFUND + REJECT
========================================= */
  /* =========================================
🔥 UNIVERSAL FINAL STOCK
SINGLE SOURCE OF TRUTH
IMEI + NON IMEI
========================================= */


  // 🔥 DEBUG DI SINI
  useEffect(() => {
    if (DEV) {
    console.log("🔥 MASTER:", masterBarang);
    }
    if (DEV) {
    console.log("🔥 STOCK:", stockGabunganToko);
    }
    const found = Object.keys(stockGabunganToko).find((k) =>
      k.includes("BATERAI SLA 12A")
    );
    if (DEV) {
    console.log("🔥 CEK SLA 12A:", found);
    }
  }, [stockGabunganToko, masterBarang]);

  /* =========================================
🔥 MASTER BARANG DARI STOCK FINAL
========================================= */
  const masterBarangFromStock = useMemo(() => {
    const list = [];

    Object.entries(stockGabunganToko).forEach(([key, qty]) => {
      if (!qty || qty <= 0) return;

      const [brand, namaBarang] = key.split("|");

      const barang = masterBarang.find(
        (b) =>
          String(b.namaBarang).toUpperCase() ===
          String(namaBarang).toUpperCase()
      );

      if (!barang) return;

      list.push({
        ...barang,
        namaBrand: brand,
        namaBarang,
        stok: qty,
      });
    });

    return list;
  }, [stockGabunganToko, masterBarang]);

  // =====================================
  // 🔥 FINAL STOCK SESUAI DetailStockToko.jsx
  // =====================================
  const stockDetailFinal = useMemo(() => {
    const map = {};

    // =====================================
    // 🔥 LOOP TRANSAKSI
    // =====================================
    allTransaksi.forEach((t) => {
      if (!t) return;

      const status = String(t.STATUS || "").toUpperCase();

      if (!["APPROVED", "REFUND"].includes(status)) {
        return;
      }

      const toko = t.NAMA_TOKO || t.toko || "";

      // =====================================
      // 🔥 FILTER TOKO
      // =====================================
      if (normalize(toko) !== normalize(tokoLogin)) {
        return;
      }

      const metode = String(t.PAYMENT_METODE || "").toUpperCase();

      const brand = t.NAMA_BRAND || t.namaBrand || "";

      const barang = t.NAMA_BARANG || t.namaBarang || "";

      const key = `${normalize(brand)}|${normalize(barang)}`;

      // =====================================
      // 🔥 INIT
      // =====================================
      if (!map[key]) {
        map[key] = 0;
      }

      // =====================================
      // 🔥 IMEI
      // =====================================
      if (t.IMEI) {
        // STOCK MASUK
        if (
          [
            "PEMBELIAN",
            "TRANSFER_MASUK",
            "REFUND",
            "RETUR",
            "VOID OPNAME",
          ].includes(metode)
        ) {
          map[key] += 1;
        }

        // STOCK KELUAR
        if (
          ["PENJUALAN", "TRANSFER_KELUAR", "REJECT", "STOK OPNAME"].includes(
            metode
          )
        ) {
          map[key] -= 1;
        }
      }

      // =====================================
      // 🔥 NON IMEI
      // =====================================
      else {
        const qty = Number(t.QTY || 0);

        // STOCK MASUK
        if (
          [
            "PEMBELIAN",
            "TRANSFER_MASUK",
            "REFUND",
            "RETUR",
            "VOID OPNAME",
          ].includes(metode)
        ) {
          map[key] += qty;
        }

        // STOCK KELUAR
        if (
          ["PENJUALAN", "TRANSFER_KELUAR", "REJECT", "STOK OPNAME"].includes(
            metode
          )
        ) {
          map[key] -= qty;
        }
      }
    });

    // =====================================
    // 🔥 HAPUS NEGATIF
    // =====================================
    Object.keys(map).forEach((k) => {
      if (map[k] < 0) {
        map[k] = 0;
      }
    });

    return map;
  }, [allTransaksi, tokoLogin]);

  // ===============================
  // HELPER: Cari toko asal IMEI
  // ===============================
  // 🔥 PRIORITAS 1: CEK TRANSFER DULU

  /* ================= IMEI AVAILABLE ================= */
  const imeiAvailableList = useMemo(() => {
    return Object.entries(globalStockMap)
      .filter(([key, val]) => val.type === "IMEI" && val.available)
      .map(([key]) => key)
      .filter((imei) => !stockRealtime?.soldImei?.[imei]);
  }, [globalStockMap, stockRealtime]);

  // =====================================
  // 🔥 FINAL IMEI AVAILABLE
  // SOURCE OF TRUTH BARU
  // =====================================
  const imeiAvailableFinalList = useMemo(() => {
    return Object.values(finalImeiStock)
      .filter((x) => x?.available === true)
      .map((x) => x.imei)
      .filter(Boolean);
  }, [finalImeiStock]);

  const findBarangUniversal = (imei) => {
    const imeiFix = String(imei || "").trim();

    // =====================================
    // 🔥 PRIORITAS 1 → TRANSFER BARANG
    // =====================================
    const tf = stokToko.find(
      (s) =>
        String(s.imei || "").trim() === imeiFix &&
        String(s.status || "AVAILABLE").toUpperCase() === "AVAILABLE"
    );

    if (tf) {
      // =====================================
      // 🔥 SUPPORT MULTI FIELD TRANSFER
      // =====================================
      const tfNamaBarang = tf.namaBarang || tf.barang || tf.NAMA_BARANG || "";

      const tfNamaBrand = tf.namaBrand || tf.brand || tf.NAMA_BRAND || "";

      // =====================================
      // 🔥 CARI MASTER BARANG
      // =====================================
      const barangTf = masterBarang.find(
        (b) =>
          String(b.namaBarang || "")
            .toUpperCase()
            .trim() ===
          String(tfNamaBarang || "")
            .toUpperCase()
            .trim()
      );

      // =====================================
      // 🔥 JIKA MASTER DITEMUKAN
      // =====================================
      if (barangTf) {
        return {
          kategoriBarang: barangTf.kategoriBarang || "HANDPHONE",

          namaBrand: barangTf.namaBrand || barangTf.brand || tfNamaBrand,

          namaBarang: barangTf.namaBarang || tfNamaBarang,

          hargaMap: barangTf.harga || {
            srp: 0,
            grosir: 0,
            reseller: 0,
          },

          fromTransfer: true,
        };
      }

      // =====================================
      // 🔥 FALLBACK MANUAL
      // =====================================
      return {
        kategoriBarang: "HANDPHONE",

        namaBrand: tfNamaBrand,

        namaBarang: tfNamaBarang,

        hargaMap: {
          srp: 0,
          grosir: 0,
          reseller: 0,
        },

        fromTransfer: true,
      };
    }

    // =====================================
    // 🔥 PRIORITAS 2 → TRANSAKSI TOKO
    // =====================================
    const trx = allTransaksi.find(
      (t) =>
        String(t.IMEI || "").trim() === imeiFix &&
        String(t.STATUS || "").toUpperCase() === "APPROVED"
    );

    // =====================================
    // 🔥 JIKA TIDAK ADA
    // =====================================
    if (!trx) return null;

    // =====================================
    // 🔥 CARI MASTER BARANG
    // =====================================
    const barang = masterBarang.find(
      (b) =>
        String(b.namaBarang || "")
          .toUpperCase()
          .trim() ===
        String(trx.NAMA_BARANG || "")
          .toUpperCase()
          .trim()
    );

    // =====================================
    // 🔥 FALLBACK JIKA MASTER TIDAK ADA
    // =====================================
    if (!barang) {
      return {
        kategoriBarang: "HANDPHONE",

        namaBrand: trx.NAMA_BRAND || trx.namaBrand || "",

        namaBarang: trx.NAMA_BARANG || trx.namaBarang || "",

        hargaMap: {
          srp: 0,
          grosir: 0,
          reseller: 0,
        },
      };
    }

    // =====================================
    // 🔥 SUCCESS
    // =====================================
    return {
      kategoriBarang: barang.kategoriBarang,

      namaBrand: barang.namaBrand || barang.brand,

      namaBarang: barang.namaBarang,

      hargaMap: barang.harga || {
        srp: 0,
        grosir: 0,
        reseller: 0,
      },
    };
  };

  /* ================= RENDER ================= */
  return (
    <div
      className={
        !tahap1Valid
          ? "opacity-50 pointer-events-none"
          : !allowManual
          ? "opacity-50 pointer-events-none"
          : ""
      }
    >
      {!tahap1Valid && (
        <div className="text-red-600 text-xs mb-3 font-semibold">
          ⚠ Lengkapi seluruh Form TAHAP 1 terlebih dahulu
        </div>
      )}

      {items.map((item, idx) => {
        if (editIndex !== null && editIndex !== idx) return null;
        if (showTable && editIndex === null && items.every(row => row.namaBarang)) return null;
        const available = catalog.filter(b => b.kategoriBarang === normalize(item.kategoriBarang));
        const brands = [...new Set(available.map(b => b.namaBrand))].sort();
        const barangReady = available.filter(b => normalize(b.namaBrand) === normalize(item.namaBrand));
        const selected = barangReady.find(b => normalize(b.namaBarang) === normalize(item.namaBarang));

        // ===============================
        // VALIDASI FINAL UNTUK TOTAL
        // ===============================
        const isImeiComplete =
          item.isImei &&
          item.imeiList &&
          item.imeiList.length === 1 &&
          item.namaBarang &&
          Number(item.qty || 0) === 1;

        const isNonImeiComplete =
          !item.isImei &&
          item.namaBarang &&
          item.qty > 0 &&
          item.hargaAktif > 0;

        const isItemComplete = isImeiComplete || isNonImeiComplete;

        const hargaAktif = isItemComplete ? Number(item.hargaAktif || 0) : 0;

        const totalItem = isItemComplete
          ? Number(item.qty || 0) * hargaAktif
          : 0;

        return (
          <div
            key={item.id}
            className="border rounded-xl p-4 mb-4 bg-white space-y-3"
          >
            {/* KATEGORI */}
            <label className="text-xs font-semibold">KATEGORI BARANG</label>
            <select
              className="w-full border rounded-lg p-2"
              value={item.kategoriBarang}
              onChange={(e) =>
                updateItem(idx, {
                  kategoriBarang: e.target.value,
                  namaBrand: "",
                  namaBarang: "", imei: "", hargaAktif: 0, hargaMap: {},
                  imeiList: [],
                  qty: 0,
                  isImei: isImeiKategori(e.target.value),
                })
              }
            >
              <option value="">-- Pilih Kategori --</option>
              {kategoriList.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>

            {/* BRAND */}
            <label className="text-xs font-semibold">NAMA BRAND</label>
            <select
              className="w-full border rounded-lg p-2"
              disabled={!item.kategoriBarang}
              value={item.namaBrand || ""}
              onChange={(e) =>
                updateItem(idx, {
                  namaBrand: e.target.value,
                  namaBarang: "", imei: "", hargaAktif: 0, hargaMap: {},
                  imeiList: [],
                  qty: 0,
                })
              }
            >
              <option value="">-- Pilih Brand --</option>
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>

            {/* BARANG */}
            <div className="space-y-1">
              <label className="text-xs font-semibold">NAMA BARANG</label>
              <select className="w-full border rounded-lg p-2" disabled={!item.namaBrand}
                value={item.namaBarang || ""}
                onChange={e => {
                  const product = barangReady.find(b => b.namaBarang === e.target.value);
                  updateItem(idx, {
                    namaBarang: product?.namaBarang || "", imei: "", imeiList: [],
                    hargaMap: product?.harga || {}, skemaHarga: "srp",
                    hargaAktif: Number(product?.harga.srp || 0), qty: product && !item.isImei ? 1 : 0,
                  });
                }}>
                <option value="">-- Pilih Nama Barang --</option>
                {barangReady.map(b => <option key={b.namaBarang} value={b.namaBarang}>
                  {b.namaBarang} · Stok {b.qty}
                </option>)}
              </select>
              {item.kategoriBarang && !available.length && <p>Belum ada stok untuk kategori ini di toko terpilih.</p>}
              {selected && item.isImei && <p>Stok tersedia: {selected.qty}</p>}
            </div>

            {/* SKEMA */}
            <label className="text-xs font-semibold">KATEGORI HARGA</label>
            <select
              className="w-full border rounded p-2"
              value={item.skemaHarga}
              onChange={(e) => {
                const skema = e.target.value;
                updateItem(idx, {
                  skemaHarga: skema,
                  hargaAktif:
                    skema === "reseller"
                      ? item.hargaAktif
                      : item.hargaMap?.[skema] || 0,
                });
              }}
            >
              <option value="srp">Harga SRP</option>
              <option value="grosir">Harga Grosir</option>
              <option value="reseller">Harga Reseller</option>
            </select>

            {item.skemaHarga === "reseller" && (
              <input
                type="number"
                className="w-full border rounded p-2"
                placeholder="Input harga reseller"
                value={item.hargaAktif}
                onChange={(e) =>
                  updateItem(idx, {
                    hargaAktif: Number(e.target.value || 0),
                  })
                }
              />
            )}

            {/* QTY — KHUSUS NON IMEI */}

            {!item.isImei && (
              <div>
                <label className="text-xs font-semibold">QTY</label>
                <input
                  type="number"
                  min={1}
                  className="w-full border rounded-lg p-2"
                  value={item.qty || 1}
                  onChange={(e) => {
                    const qtyInput = Number(e.target.value || 1);

                    const key =
                      `${normalize(item.namaBrand)}|` +
                      `${normalize(item.namaBarang)}`;

                    // =====================================
                    // 🔥 FINAL STOCK TOKO
                    // SINGLE SOURCE OF TRUTH
                    // =====================================
                    const stokTersedia = selected?.qty || 0;

                    // =====================================
                    // 🔥 MINIMAL QTY
                    // =====================================
                    if (qtyInput <= 0) {
                      updateItem(idx, {
                        qty: 1,
                      });

                      return;
                    }

                    // =====================================
                    // 🔥 BLOCK MELEBIHI STOK
                    // =====================================
                    if (qtyInput > stokTersedia) {
                      alert(
                        `❌ Qty melebihi stok toko\n\nStok tersedia: ${stokTersedia}`
                      );

                      updateItem(idx, {
                        qty: stokTersedia,
                      });

                      return;
                    }

                    // =====================================
                    // 🔥 SUCCESS
                    // =====================================
                    updateItem(idx, {
                      qty: qtyInput,
                    });
                  }}
                />

                {!item.isImei && item.namaBarang && (
                  <div className="text-xs text-gray-500">
                    Stok tersedia:{" "}
                    {finalNonImeiStock[
                      `${normalize(item.namaBrand)}|${normalize(
                        item.namaBarang
                      )}`
                    ] || 0}
                  </div>
                )}
              </div>
            )}

            {/* IMEI — HANYA MUNCUL JIKA BARANG IMEI */}
            {item.isImei && (
              <>
                <label className="text-xs font-semibold">NO IMEI</label>
                <input
                  list={`imei-${idx}`}
                  className="border rounded px-2 py-1 w-full"
                  placeholder="Cari / ketik IMEI"
                  value={item.imei || ""}
                  onChange={async (e) => {
                    const val = e.target.value;

                    if (!val && item.imeiList?.length) {
                      for (const im of item.imeiList) {
                        await unlockImeiRealtime(
                          im,
                          userLogin.uid || userLogin.username
                        );
                      }
                    }

                    setImeiKeyword(val);
                    updateItem(idx, {
                      imei: val,
                      imeiList: [],
                      qty: 0,
                    });
                  }}
                  onBlur={async () => {
                      const imei = selected?.imeis.find(code => normalize(code) === normalize(item.imei));
                      if (!imei || items.some((row,i) => i !== idx && row.imeiList?.includes(imei))) {
                        if (item.imei) alert("IMEI tidak tersedia untuk barang ini atau sudah dipilih.");
                        updateItem(idx, { imei: "", imeiList: [], qty: 0 });
                        return;
                      }
                      updateItem(idx, { imei, imeiList: [imei], qty: 1 });

                  }}
                />

                {item.imei && (
                  <div className="text-xs mt-1 space-y-1">
                    <div className="text-blue-600">
                      🔍 Status IMEI:{" "}
                      {globalStockMap[item.imei]?.available
                        ? "READY"
                        : "TIDAK TERSEDIA"}
                    </div>

                    {globalStockMap[item.imei] && (
                      <div className="text-gray-500">
                        Source:{" "}
                        {globalStockMap[item.imei]?.type === "IMEI"
                          ? "STOK GLOBAL"
                          : "UNKNOWN"}
                      </div>
                    )}
                  </div>
                )}

                <datalist id={`imei-${idx}`}>
                    {(selected?.imeis || [])
                    .filter((im) =>
                      im.toLowerCase().includes(imeiKeyword.toLowerCase())
                    )
                    .map((im) => (
                      <option key={im} value={im} />
                    ))}
                </datalist>
              </>
            )}

            {!item.isImei && (
              <div className="text-xs text-gray-500">
                ℹ️ Harga Accessories Bundling
              </div>
            )}

            {editIndex === idx && (
              <button
                className="btn btn-success w-full mt-4"
                onClick={() => {
                  setEditIndex(null); // tutup form
                  setShowTable(true); // pastikan table tetap tampil
                }}
              >
                ✅ Simpan Perubahan
              </button>
            )}

            <div className="text-right font-bold text-green-700">
              {isItemComplete ? (
                <>TOTAL PENJUALAN: Rp {totalItem.toLocaleString("id-ID")}</>
              ) : (
                <span className="text-gray-400 text-xs">
                  Lengkapi IMEI & harga terlebih dahulu
                </span>
              )}
            </div>
          </div>
        );
      })}

      {showTable && items.length > 0 && (
        <div className="mt-6 border rounded-xl">
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-sm border border-gray-300">
              <thead className="bg-gray-100">
                <tr>
                  <th className="border border-gray-300 p-2 text-center">No</th>
                  <th className="border border-gray-300 p-2 text-left">
                    Kategori
                  </th>
                  <th className="border border-gray-300 p-2 text-left">
                    Brand
                  </th>
                  <th className="border border-gray-300 p-2 text-left">
                    Barang
                  </th>
                  <th className="border border-gray-300 p-2 text-center">
                    Qty
                  </th>
                  <th className="border border-gray-300 p-2 text-right">
                    Harga
                  </th>
                  <th className="border border-gray-300 p-2 text-right">
                    Total
                  </th>
                  <th className="border border-gray-300 p-2 text-center">
                    AKSI
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => {
                  if (!it.namaBarang) return null;
                  const total =
                    Number(it.qty || 0) * Number(it.hargaAktif || 0);

                  return (
                    <tr key={it.id}>
                      <td className="border border-gray-300 p-2 text-center font-semibold">
                        {i + 1}
                      </td>
                      <td className="border border-gray-300 p-2">
                        {it.kategoriBarang}
                      </td>
                      <td className="border border-gray-300 p-2">
                        {it.namaBrand}
                      </td>
                      <td className="border border-gray-300 p-2">
                        {it.namaBarang}
                        {it.isImei && (
                          <div className="text-xs text-gray-500">
                            IMEI: {it.imeiList?.[0]}
                          </div>
                        )}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {it.qty}
                      </td>
                      <td className="border border-gray-300 p-2 text-right">
                        Rp {Number(it.hargaAktif || 0).toLocaleString("id-ID")}
                      </td>
                      <td className="border border-gray-300 p-2 text-right font-semibold text-green-700">
                        Rp {total.toLocaleString("id-ID")}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        <div className="flex justify-center gap-2">
                          <button
                            className="btn btn-xs btn-warning"
                            onClick={() => handleEdit(i)}
                          >
                            EDIT
                          </button>
                          <button
                            className="btn btn-xs btn-error"
                            onClick={() => handleDelete(i)}
                          >
                            DELETE
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* 🔥 GRAND TOTAL */}
          <div className="flex justify-end p-4 bg-gray-50 border-t">
            <div className="text-right">
              <div className="text-sm text-gray-600">GRAND TOTAL</div>
              <div className="text-2xl font-bold text-green-700">
                Rp {grandTotal.toLocaleString("id-ID")}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <button
          className="btn btn-outline flex-1"
          disabled={!allowManual || !tahap1Valid}
          onClick={handleShowTable}
        >
            {showTable && editIndex === null ? "➕ Tambah Barang Lain" : "➕ Tambah Barang"}
        </button>

        <button
          className="btn btn-outline btn-error flex-1"
          disabled={!allowManual || !tahap1Valid || items.length === 0}
          onClick={() => {
            const last = items[items.length - 1];
            last?.imeiList?.forEach((im) =>
              unlockImeiRealtime(im, userLogin.uid || userLogin.username)
            );
              setEditIndex(null);
              if (items.length <= 1) setShowTable(false);
              safeOnChange(items.slice(0, -1));
          }}
        >
          ❌ Cancel
        </button>
      </div>
    </div>
  );
}
