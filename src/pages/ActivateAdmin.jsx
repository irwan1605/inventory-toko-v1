import React, { useState } from "react";
import { activateSuperadmin } from "../lib/inventory";

export default function ActivateAdmin({ failed }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(failed);
  async function submit(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("invite");
    setBusy(true);
    try {
      await activateSuperadmin(code);
      window.location.replace("/dashboard");
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <label htmlFor="invite">Kode undangan superadmin</label>
      <input id="invite" type="password" required autoComplete="off" name="invite"
        className="w-full rounded-lg border px-3 py-2" />
      {error && <p role="alert" className="text-sm text-red-700">Aktivasi gagal. Periksa koneksi dan kode undangan. Kode yang sudah dipakai tidak dapat digunakan kembali.</p>}
      <button disabled={busy} className="text-indigo-700 font-semibold">Aktifkan superadmin</button>
    </form>
  );
}
