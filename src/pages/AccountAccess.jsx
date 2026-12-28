import PasswordField from "../components/PasswordField";
import { createStaff } from "../lib/createStaff";
import React, { useEffect, useState } from "react";
import { get, onValue, ref, runTransaction } from "firebase/database";
import { auth, db, localMode } from "../lib/firebaseClient";
import TOKO_LABELS, { storeId } from "../data/TokoLabels";
import { listenMasterToko } from "../services/FirebaseService";

export const roleNames = { superadmin: "Superadmin", admin: "Admin", picadmin: "PIC Admin" };

export default function AccountAccess({ user }) {
  if (user?.role !== "superadmin") return null;
  return <Accounts />;
}

function Accounts() {
  const [editing, setEditing] = useState(null);
  const [notice,setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [profiles, setProfiles] = useState({});
  const [stores, setStores] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => listenMasterToko(setStores), []);
  useEffect(() => onValue(ref(db, "profiles"), snap => setProfiles(snap.val() || {}),
    () => setError("Daftar akun tidak dapat dimuat.")), []);
  async function removeStaff(uid, row) {
    if (busy || (!row.deleted && !["picadmin","admin"].includes(row.role))) return;
    if (localMode) {
      setError("Penghapusan permanen hanya tersedia dalam mode Firebase online.");
      return;
    }
    if (!window.confirm("Hapus permanen akun " + (row.email || uid) + " dari Firebase Authentication dan Realtime Database? Email dapat didaftarkan ulang. Riwayat transaksi tetap tersimpan.")) return;
    setBusy(true);
    setError("");
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch("https://inventory-toko-v1.vercel.app/api/delete-staff", {
        method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        redirect:"error", body:JSON.stringify({uid})
      });
      const result = await response.json();
      if (!response.ok || !result.deleted) setError(result.error || "Penghapusan belum selesai. Coba lagi.");
    } catch {
      setError("Periksa sesi dan koneksi Anda, lalu coba hapus lagi.");
    } finally {
      setBusy(false);
    }
  }
  async function submitUser(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (busy) return;
    if (editing.passwordOnly) {
      const password = data.get("password");
      if (password !== data.get("confirm")) return setError("Konfirmasi kata sandi tidak cocok.");
      if (localMode) return setError("Perubahan password memerlukan Firebase online.");
      setBusy(true);
      setError("");
      try {
        const token = await auth.currentUser.getIdToken();
        const response = await fetch("https://inventory-toko-v1.vercel.app/api/update-staff", {
          method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
          redirect:"error", body:JSON.stringify({action:"password",uid:editing.uid,previousEmail:editing.email,password})
        });
        const result = await response.json();
        if (!response.ok || !result.updated) return setError(result.error || "Password gagal diperbarui.");
        setNotice("Password berhasil diperbarui untuk " + editing.email);
        setEditing(null);
      } catch { setError("Periksa sesi dan koneksi Anda."); }
      finally { setBusy(false); }
      return;
    }
    const name = editing.name.trim();
    const email = editing.email.trim().toLowerCase();
    if (!name) return setError("Nama user wajib diisi.");
    const fields = {name, role:editing.role, toko:editing.toko};
    if (editing.uid) return save(editing.uid, editing.row, {...fields,email});
    if (data.get("password") !== data.get("confirm")) return setError("Konfirmasi kata sandi tidak cocok.");
    setBusy(true);
    setError("");
    try {
      await createStaff(email,data.get("password"),fields);
      setQuery("");
      setNotice(email + " ditambahkan. Pilih Setujui untuk memberi akses.");
      setEditing(null);
    } catch (err) {
      setError(err.code === "auth/email-already-in-use" ? "Email sudah digunakan." : "Gagal menambah user. Periksa isian dan koneksi.");
    } finally { setBusy(false); }
  }
  async function save(uid, row, changes) {
    if (busy || !["picadmin","admin"].includes(row.role)) return;
    setError("");
    setBusy(true);
    try {
      const next = { ...row, ...changes };
      if (next.active && (!row.active || next.toko !== row.toko)) {
        if (!stores) throw new Error("Daftar toko belum dimuat.");
        const matches = stores.filter(store => storeId(store.nama) === next.toko);
        if (matches.length > 1) throw new Error("Nama toko ganda. Periksa Master Toko.");
        next.storeKey = matches[0]?.id || String(next.toko);
      }
      if (!next.active) delete next.storeKey;
      if (next.active && next.role === "admin") next.adminStore = next.storeKey;
      else delete next.adminStore;
      if (next.email !== row.email || row.pendingEmail) {
        if (localMode) throw new Error("Perubahan email memerlukan mode online.");
        const token = await auth.currentUser.getIdToken();
        const response = await fetch("https://inventory-toko-v1.vercel.app/api/update-staff", {
          method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
          redirect:"error",body:JSON.stringify({uid,email:next.email,previousEmail:row.email})
        });
        const result = await response.json();
        if (!response.ok || !result.updated) throw new Error(result.error || "Email gagal diperbarui.");
        await get(ref(db, "profiles/" + uid));
        delete next.pendingEmail;
      }
      const result = await runTransaction(ref(db, "profiles/" + uid), current => {
        if (!current || current.deleted || current.pendingEmail || current.email !== next.email || ["name","role","toko","active","storeKey"].some(k => current[k] !== row[k])) return;
        return next;
      }, { applyLocally: false });
      if (!result.committed) throw new Error("Profil sudah berubah. Periksa kembali data terbaru.");
      setEditing(null);
    } catch (err) {
      setError(err.code ? "Perubahan gagal. Periksa izin dan koneksi Firebase." : err.message);
    } finally {
      setBusy(false);
    }
  }
  const rows = Object.entries(profiles).filter(([, row]) =>
    [row.email, row.name, roleNames[row.role], TOKO_LABELS[row.toko] || "Semua toko"]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="max-w-6xl mx-auto p-3">
    <button className="float-right rounded-lg bg-indigo-700 text-white px-4 py-2" disabled={busy || !!editing}
      onClick={() => { setNotice(""); setError(""); setEditing({name:"",email:"",role:"picadmin",toko:""}); }}>+ Tambah User</button>
    <h1 className="text-2xl font-bold text-slate-800">User Management</h1>
    <p className="mt-1 text-sm text-slate-500">{localMode ? "Akun localhost" : "Akun Firebase"} · Maksimal 3 superadmin</p>
    <input type="search" aria-label="Cari pengguna" placeholder="Cari email, peran, atau toko"
      className="mt-4 w-full max-w-md border rounded-lg px-3 py-2" value={query}
      onChange={event => setQuery(event.target.value)} />
    {editing && <form className="mt-4 rounded-xl border bg-white p-4 space-y-3" onSubmit={submitUser}>
      <h2 className="font-semibold">{editing.passwordOnly ? "Edit Password - " + editing.email : editing.uid ? "Edit User" : "Tambah User"}</h2>
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        {!editing.passwordOnly && <>
        <label>Nama user<input className="block w-full border rounded p-2" required maxLength={80} value={editing.name}
          onChange={e => setEditing({...editing,name:e.target.value})} /></label>
        <label>Email<input className="block w-full border rounded p-2" type="email" autoComplete="off" required maxLength={254}
          readOnly={!!editing.row?.pendingEmail} value={editing.email} onChange={e => setEditing({...editing,email:e.target.value})} /></label>
        <label>Peran<select className="block border rounded p-2" value={editing.role}
          onChange={e => setEditing({...editing,role:e.target.value})}>
          <option value="picadmin">PIC Admin</option><option value="admin">Admin</option>
        </select></label>
        <label>Nama toko<select required className="block border rounded p-2" value={editing.toko}
          onChange={e => setEditing({...editing,toko:Number(e.target.value)})}>
          <option disabled value="">Pilih toko</option>
          {Object.entries(TOKO_LABELS).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        </>}
        {(!editing.uid || editing.passwordOnly) && ["password","confirm"].map((id,i) => <div key={id}>
          <label htmlFor={id}>{i ? "Konfirmasi kata sandi" : editing.passwordOnly ? "Kata sandi baru" : "Kata sandi"}</label>
          <PasswordField id={id} name={id} required minLength={editing.passwordOnly ? 8 : 6} maxLength={128} autoComplete="new-password"
            label={i ? "konfirmasi kata sandi" : "kata sandi"} className="w-full rounded border p-2" />
        </div>)}
      </fieldset>
      {!editing.uid && <p className="text-sm text-slate-600">Akun baru berstatus Menunggu. Pilih Setujui di tabel untuk memberi akses.</p>}
      <button disabled={busy} className="rounded bg-indigo-700 text-white px-4 py-2">Simpan</button>
      <button disabled={busy} type="button" className="ml-4" onClick={() => setEditing(null)}>Batal</button>
    </form>}
    {notice && !editing && !error && <p role="status" className="mt-3 text-green-700">{notice}</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="mt-5 overflow-auto rounded-xl border shadow-sm">
      <table className="w-full text-sm text-left">
        <thead className="bg-indigo-700 text-white"><tr>{["Nama user","Email","Peran","Toko","Status","Password","Akses"].map(h => <th key={h} className="p-4">{h}</th>)}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={7} className="p-5 text-center">{query ? "Pengguna tidak ditemukan" : "Belum ada akun terdaftar"}</td></tr>}{rows.map(([uid, row]) =>
          <tr key={uid} className="border-t bg-white">
            <td className="p-4">{row.name || row.email?.split("@")[0] || "—"}</td><td className="p-4">{row.email || uid}</td><td className="p-4">{roleNames[row.role] || "Staf"}</td>
            <td className="p-4">{TOKO_LABELS[row.toko] || (row.deleted ? "—" : "Semua toko")}</td>
            <td className="p-4">{row.deleted ? "Penghapusan tertunda" : row.pendingEmail ? "Simpan ulang email" : row.active ? "Aktif" : "Menunggu"}</td>
            <td className="p-4">{!row.deleted && ["admin","picadmin"].includes(row.role) ?
              <button disabled={busy || !!editing || !!row.pendingEmail} className="whitespace-nowrap font-semibold text-indigo-700"
                onClick={() => {setError("");setNotice("");setEditing({uid,email:row.email,passwordOnly:true});}}>Edit Password</button> : "-"}</td>
            <td className="p-4">{row.role === "superadmin" ? "Penuh" : row.deleted ? <button disabled={busy} className="text-red-700" onClick={() => removeStaff(uid,row)}>Coba hapus lagi</button> :
              <div className="flex gap-3 whitespace-nowrap">
                <button disabled={busy || !!editing} className="text-indigo-700 font-semibold" onClick={() => save(uid,row,{active:!row.active})}>{row.active ? "Cabut akses" : "Setujui"}</button>
                <button disabled={busy || !!editing} className="text-blue-700" onClick={() => setEditing({uid,row,role:row.role,toko:row.toko,email:row.pendingEmail || row.email,name:row.name || row.email.split("@")[0]})}>Edit</button>
                <button disabled={busy || !!editing} className="text-red-700" onClick={() => removeStaff(uid,row)}>Hapus</button>
              </div>}</td>
          </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
