import React, { useEffect, useState } from "react";
import { onValue, ref, update } from "firebase/database";
import { db, localMode } from "../lib/firebaseClient";
import TOKO_LABELS, { storeId } from "../data/TokoLabels";
import { listenMasterToko } from "../services/FirebaseService";

export const roleNames = { superadmin: "Superadmin", admin: "Admin", picadmin: "PIC Admin" };

export default function AccountAccess() {
  const [query, setQuery] = useState("");
  const [profiles, setProfiles] = useState({});
  const [stores, setStores] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => listenMasterToko(setStores), []);
  useEffect(() => onValue(ref(db, "profiles"), snap => setProfiles(snap.val() || {}),
    () => setError("Daftar akun tidak dapat dimuat.")), []);
  async function toggle(uid, row) {
    setError("");
    const key = stores.find(store => storeId(store.nama) === row.toko)?.id || String(row.toko);
    try {
      await update(ref(db, "profiles/" + uid), { active: !row.active, storeKey: row.active ? null : key });
    } catch {
      setError("Perubahan akses gagal disimpan.");
    }
  }
  const rows = Object.entries(profiles).filter(([, row]) =>
    [row.email, roleNames[row.role], TOKO_LABELS[row.toko] || "Semua toko"]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="max-w-6xl mx-auto p-3">
    <h1 className="text-2xl font-bold text-slate-800">User Management</h1>
    <p className="mt-1 text-sm text-slate-500">{localMode ? "Akun localhost" : "Akun Firebase"} · Maksimal 3 superadmin</p>
    <input type="search" aria-label="Cari pengguna" placeholder="Cari email, peran, atau toko"
      className="mt-4 w-full max-w-md border rounded-lg px-3 py-2" value={query}
      onChange={event => setQuery(event.target.value)} />
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="mt-5 overflow-auto rounded-xl border shadow-sm">
      <table className="w-full text-sm text-left">
        <thead className="bg-indigo-700 text-white"><tr>{["Email","Peran","Toko","Status","Akses"].map(h => <th key={h} className="p-4">{h}</th>)}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={5} className="p-5 text-center">{query ? "Pengguna tidak ditemukan" : "Belum ada akun terdaftar"}</td></tr>}{rows.map(([uid, row]) =>
          <tr key={uid} className="border-t bg-white">
            <td className="p-4">{row.email}</td><td className="p-4">{roleNames[row.role]}</td>
            <td className="p-4">{TOKO_LABELS[row.toko] || "Semua toko"}</td>
            <td className="p-4">{row.active ? "Aktif" : "Menunggu"}</td>
            <td className="p-4">{row.role === "superadmin" ? "Penuh" :
              <button className={row.active ? "text-red-700" : "text-indigo-700 font-semibold"} onClick={() => toggle(uid,row)}>{row.active ? "Cabut akses" : "Setujui"}</button>}</td>
          </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
