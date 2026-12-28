import React, { useEffect, useState } from "react";
import { equalTo, onValue, orderByChild, query, ref, set } from "firebase/database";
import { auth, db, localMode } from "../lib/firebaseClient";
import TOKO_LABELS from "../data/TokoLabels";

export default function StoreAdmins({user}) {
  const [admins,setAdmins]=useState(null);
  const [editing,setEditing]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const allowed=user.role==="picadmin" && !!user.storeKey;
  useEffect(()=>{
    if(!allowed) return;
    const directory=query(ref(db,"profiles"),orderByChild("adminStore"),equalTo(user.storeKey));
    return onValue(directory,snap=>{
      const rows=Object.entries(snap.val()||{}).filter(([id,p])=>
        id!==user.uid && p.role==="admin" && p.active===true && p.toko===user.toko &&
        p.storeKey===user.storeKey && !p.deleted);
      setAdmins(rows);
      setEditing(prev=>rows.some(([id])=>id===prev?.id)?prev:null);
    },()=>{setAdmins([]);setEditing(null);setError("Daftar Admin toko tidak dapat dimuat.");});
  },[allowed,user.uid,user.storeKey,user.toko]);
  if(!allowed) return null;
  async function save(e){
    e.preventDefault();
    const name=editing.name.trim();
    if(!name) return setError("Nama tidak boleh kosong.");
    setBusy(true);setNotice("");setError("");
    try {
      await set(ref(db,"profiles/"+editing.id+"/name"),name);
      setEditing(null);setNotice("Nama Admin diperbarui.");
    }catch{setError("Gagal menyimpan. Periksa izin dan status akun.");}
    finally{setBusy(false);}
  }
  async function remove(uid,row){
    if(busy) return;
    if(localMode) return setError("Penghapusan akun hanya tersedia di Firebase online.");
    if(!window.confirm("Hapus permanen Admin "+row.email+" di "+TOKO_LABELS[user.toko]+" dari Firebase Authentication dan Realtime Database? Riwayat transaksi tetap tersimpan."))return;
    setBusy(true);setError("");setNotice("");
    try{
      const token=await auth.currentUser.getIdToken();
      const response=await fetch("https://inventory-toko-v1.vercel.app/api/delete-staff",{
        method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        redirect:"error",body:JSON.stringify({uid,picUid:user.uid,previousEmail:row.email})
      });
      const result=await response.json();
      if(!response.ok||!result.deleted)setError(result.error||"Hubungi Superadmin untuk memeriksa penghapusan.");
      else setNotice("Akun Admin dihapus.");
    }catch{setError("Penghapusan belum terkonfirmasi. Periksa koneksi atau hubungi Superadmin.");}
    finally{setBusy(false);}
  }
  return <section className="space-y-4">
    <h2 className="font-semibold">Admin aktif · {TOKO_LABELS[user.toko]}</h2>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status" className="text-emerald-700">{notice}</p>}
    {editing && <form onSubmit={save} className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-4">
      <label className="flex-1">Nama user<input className="mt-1 block w-full rounded-lg border p-2" required maxLength={80}
        value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
      <button disabled={busy} className="rounded-lg bg-indigo-700 px-4 py-2 text-white">Simpan</button>
      <button className="p-2" disabled={busy} type="button" onClick={()=>setEditing(null)}>Batal</button>
    </form>}
    <div className="overflow-auto rounded-xl border bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-indigo-50"><tr>{["Nama user","Email","Status","Aksi"].map(h=><th key={h} className="p-4">{h}</th>)}</tr></thead>
        <tbody>{admins?.map(([id,row])=><tr key={id} className="border-t">
          <td className="p-4">{row.name||"—"}</td><td className="p-4">{row.email}</td>
          <td className="p-4 text-emerald-700">Aktif</td>
          <td className="whitespace-nowrap p-4">{row.pendingEmail?"Perubahan email sedang diproses":<>
            <button disabled={busy||!!editing} className="mr-4 font-semibold text-indigo-700"
              onClick={()=>{setError("");setNotice("");setEditing({id,name:row.name||""});}}>Edit</button>
            <button disabled={busy||!!editing} className="font-semibold text-red-700" onClick={()=>remove(id,row)}>Hapus</button>
          </>}</td>
        </tr>)}</tbody>
      </table>
      {!admins?.length && !error && <p className="p-5">{admins?"Belum ada Admin aktif di toko ini.":"Memuat daftar Admin…"}</p>}
    </div>
  </section>;
}
