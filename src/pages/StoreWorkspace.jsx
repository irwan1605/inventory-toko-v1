import React, { useEffect, useState } from "react";
import { onValue, ref, push, set } from "firebase/database";
import { db } from "../lib/firebaseClient";
import TOKO_LABELS from "../data/TokoLabels";
import { roleNames } from "./AccountAccess";
import { LogOut, Store } from "lucide-react";

const money = value => Number(value || 0).toLocaleString("id-ID", {style:"currency", currency:"IDR", maximumFractionDigits:0});

export default function StoreWorkspace({user, logout}) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = TOKO_LABELS[user.toko];
  const path = "toko/" + user.storeKey + "/transaksi";
  const admin = user.role === "admin";
  useEffect(() => onValue(ref(db,path), snap => {
    setRows(Object.entries(snap.val() || {}).filter(([,r]) => r.PAYMENT_METODE === "PENJUALAN")
      .map(([key,r]) => ({...r,key})).sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)));
  }, () => { setRows([]); setError("Akses transaksi tidak tersedia."); }), [path]);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (busy || !fields.get("product").trim()) return;
    setBusy(true);
    setError("");
    try {
      const item = push(ref(db,path));
      await set(item, {
        tokoId:user.storeKey, NAMA_TOKO:name, NAMA_BARANG:fields.get("product").trim(),
        QTY:Number(fields.get("qty")), HARGA_UNIT:Number(fields.get("price")),
        createdBy:user.uid, createdAt:Date.now(), STATUS:"Pending", PAYMENT_METODE:"PENJUALAN",
        NO_INVOICE:"INV-" + item.key, TANGGAL_TRANSAKSI:new Date().toLocaleDateString("sv-SE")
      });
      form.reset();
    } catch { setError("Penjualan tidak dapat disimpan."); }
    finally { setBusy(false); }
  }
  async function approve(row) {
    try { await set(ref(db,path+"/"+row.key+"/STATUS"),"Approved"); }
    catch { setError("Persetujuan gagal. Periksa status transaksi."); }
  }
  const pending = rows.filter(r => r.STATUS === "Pending");
  const approved = rows.filter(r => r.STATUS === "Approved");
  return <div className="min-h-screen bg-slate-50 text-slate-800">
    <header className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-6 py-4">
      <h1 className="text-xl font-bold">MILA PHONE</h1>
      <span>{roleNames[user.role]} · {user.name || user.username}</span>
      <button className="flex gap-2 items-center" onClick={logout}><LogOut size={16}/>Keluar</button>
    </header>
    <main className="mx-auto max-w-6xl p-5 space-y-5">
      <h2 className="flex gap-3 items-center text-2xl font-bold"><Store />{name}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {[["Menunggu persetujuan",pending.length],["Penjualan disetujui",approved.length],
          ["Omzet",money(approved.reduce((s,r)=>s+Number(r.QTY||0)*Number(r.HARGA_UNIT||0),0))]].map(([title,value])=>
          <div key={title} className="rounded-xl bg-white p-5 border shadow-sm"><span className="text-sm text-slate-500">{title}</span><p className="text-xl font-bold mt-2">{value}</p></div>)}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!admin && <form onSubmit={submit} className="rounded-xl bg-white border p-5 grid gap-3 sm:grid-cols-4">
        <label>Nama barang<input className="mt-1 p-2 w-full border rounded" name="product" maxLength={120} required /></label>
        <label>Jumlah<input className="mt-1 p-2 w-full border rounded" name="qty" type="number" defaultValue={1} min="1" required /></label>
        <label>Harga satuan<input className="mt-1 p-2 w-full border rounded" name="price" type="number" min="1" required /></label>
        <button disabled={busy} className="self-end rounded-lg p-2 bg-indigo-600 text-white">Ajukan penjualan</button>
      </form>}
      <section className="bg-white rounded-xl border p-5 overflow-auto">
        <h3 className="text-lg font-bold mb-4">{admin ? "Persetujuan dan laporan penjualan" : "Riwayat penjualan"}</h3>
        <table className="w-full text-sm text-left"><thead className="bg-slate-100"><tr>
          {["Tanggal","Barang","Jumlah","Total","Status"].map(h=><th key={h} className="p-3">{h}</th>)}
        </tr></thead><tbody>{rows.map(r=><tr key={r.key} className="border-t">
          <td className="p-3">{r.TANGGAL_TRANSAKSI}</td><td>{r.NAMA_BARANG}</td><td>{r.QTY}</td><td>{money(r.QTY*r.HARGA_UNIT)}</td>
          <td>{admin && r.STATUS==="Pending" && r.createdBy && r.createdBy!==user.uid ?
            <button className="text-indigo-700 font-semibold" onClick={()=>approve(r)}>Setujui</button> : r.STATUS}</td>
        </tr>)}</tbody></table>
        {!rows.length && <p className="py-5 text-sm text-slate-500">Belum ada penjualan di toko ini.</p>}
      </section>
    </main>
  </div>;
}
