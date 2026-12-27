import PasswordField from "../components/PasswordField";
import TOKO_LABELS from "../data/TokoLabels";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function Register({ register, local = false, watchAvailability }) {
  const [error, setError] = useState("");
  const [available, setAvailable] = useState(!watchAvailability);
  const [selection, setRole] = useState(null);
  useEffect(() => {
    if (!watchAvailability) return;
    return watchAvailability(open => {
      setAvailable(open);
      if (!open) setRole(previous => previous === "superadmin" ? "picadmin" : previous);
    });
  }, [watchAvailability]);
  const role = selection || (local && available ? "superadmin" : "picadmin");
  const admin = role === "superadmin";
  const staff = role === "picadmin" || role === "admin";
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const name = fields.get("name").trim();
    if (!name) return setError("Nama user wajib diisi.");
    const password = fields.get("password");
    if (password !== fields.get("confirm")) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const email = fields.get("email").trim();
      if (admin) await register(email, password, local ? "local" : "superadmin", {name});
      else await register(email, password, null, { name, role, toko: Number(fields.get("toko")) });

    } catch (err) {
      if (["admin/full", "local/full"].includes(err.code)) {
        setAvailable(false);
        setRole("picadmin");
      }
      const messages = {
        "admin/full": "Kuota 3 superadmin sudah penuh.",
        "local/full": "Kuota 3 superadmin lokal sudah penuh. Masuk dengan akun yang sudah terdaftar.",
        "auth/email-already-in-use": "Email sudah terdaftar. Silakan masuk.",
        "auth/invalid-email": "Alamat email tidak valid.",
        "auth/weak-password": "Gunakan kata sandi yang lebih kuat.",
        "auth/operation-not-allowed": "Pendaftaran Email/Password belum aktif. Hubungi admin.",
        "auth/configuration-not-found": "Firebase Authentication belum aktif. Hubungi admin.",
        "auth/too-many-requests": "Terlalu banyak percobaan. Silakan coba lagi nanti.",
      };
      setError(messages[err.code] || "Gagal mendaftar. Periksa koneksi dan coba lagi.");
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-white p-4">
      <div className="w-full max-w-md">
        <section className="bg-white rounded-2xl shadow-xl p-6">
          <img src="/logoMMT.png" alt="Mila Phone" className="mx-auto h-12 w-12 object-contain" />
          <h1 className="text-center mt-3 text-2xl font-bold text-slate-800">Daftar Akun</h1>
          <p className="mb-6 text-center text-slate-500 text-sm">{local ? "Inventory Pusat · Lokal" : "Inventory Pusat"}</p>
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-xs font-medium text-slate-600">Nama User<input required disabled={busy} name="name" autoComplete="name" maxLength={80} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900" /></label>
            <div>
              <label htmlFor="accountType" className="block text-xs font-medium text-slate-600">Jenis akun</label>
              <select id="accountType" disabled={busy} value={role}
                onChange={event => { setRole(event.target.value); setError(""); }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="picadmin">PIC Admin</option>
                <option value="admin">Admin</option>
                {available && <option value="superadmin">Superadmin</option>}
              </select>
            </div>
            {staff && <div>
              <label htmlFor="toko" className="block text-xs font-medium text-slate-600">Nama toko</label>
              <select id="toko" name="toko" defaultValue="" required disabled={busy}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="" disabled>Pilih toko yang dipegang</option>
                {Object.entries(TOKO_LABELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>}
            {[
              ["email", "Email", "email"],
              ["password", "Kata sandi", "password"],
              ["confirm", "Konfirmasi kata sandi", "password"],
            ].map(([name, label, type]) => {
              const Field = type === "password" ? PasswordField : "input";
              return (
              <div key={name}>
                <label htmlFor={name} className="block text-xs font-medium text-slate-600">{label}</label>
                <Field {...(type === "password" ? { label: label.toLowerCase() } : {})} id={name} name={name} type={type} required disabled={busy}
                  autoComplete={type === "email" ? "email" : "new-password"}
                  minLength={type === "password" ? 6 : undefined}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                {name === "password" && <p className="mt-1 text-xs text-slate-500">Minimal 6 karakter.</p>}
              </div>
            ); })}
            <p className="text-xs text-slate-500">{admin ? (local ? "Maksimal 3 superadmin lokal. Setelah daftar, Anda langsung masuk ke dashboard." : "Tiga superadmin pertama langsung masuk ke dashboard.") : "Superadmin akan memeriksa akses toko Anda setelah pendaftaran."}</p>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <button disabled={busy} className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 shadow-md disabled:opacity-60">
              {busy ? "Mendaftarkan…" : "Daftar"}
            </button>
          </form>
        </section>
        <p className="mt-4 text-center text-sm text-slate-500">Sudah punya akun? <Link className="text-indigo-600 font-semibold" to="/">Masuk</Link></p>
      </div>
    </main>
  );
}
