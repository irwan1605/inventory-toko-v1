import PasswordField from "../components/PasswordField";
import { Link } from "react-router-dom";
// src/pages/Login.jsx
import React, { useState } from "react";
import defaultUsers from "../data/UserManagementRole";

export default function Login({ onLogin, authenticate }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (authenticate) {
      setError("");
      try {
        await authenticate(username, password);
      } catch (err) {
        setError(["auth/configuration-not-found", "auth/operation-not-allowed"].includes(err.code)
          ? "Aktifkan Email/Password di Firebase Authentication."
          : "Gagal masuk. Periksa email, kata sandi, dan koneksi.");
      }
      return;
    }
    let users = defaultUsers;
    try {
      const ls = JSON.parse(localStorage.getItem("users"));
      if (Array.isArray(ls)) users = ls;
    } catch {
      // Gunakan akun bawaan jika data lokal tidak dapat dibaca.
    }
    const u = users.find(
      (x) =>
        (x.username || "").trim().toLowerCase() === username.trim().toLowerCase() &&
        (x.password || "") === password
    );
    if (!u) {
      alert("Username/Password salah.");
      return;
    }

    // Normalisasi user yang login -> pastikan role & toko konsisten
    let role = u.role;
    let toko = u.toko;

    // Bila role pic_toko<something> tapi toko belum numerik, coba paksa numerik
    if (String(role).startsWith("pic_toko")) {
      const pickNum = Number(String(role).replace("pic_toko", "")) || Number(toko) || null;
      if (Number.isFinite(pickNum)) {
        role = `pic_toko${pickNum}`;
        toko = pickNum;
      }
    }

    const logged = {
      username: u.username,
      name: u.name || u.nama || u.username,
      role,
      toko, // numerik untuk PIC (null untuk superadmin)
    };
    localStorage.setItem("user", JSON.stringify(logged));
    if (typeof onLogin === "function") onLogin(logged);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-4">
      <div className="w-full max-w-md">
        <div className="bg-white/80 backdrop-blur rounded-2xl shadow-xl p-6">
          <div className="text-center mb-6">
            <img src="/logoMMT.png" alt="Logo" className="mx-auto h-12 w-12 object-contain" />
            <h1 className="mt-3 text-2xl font-bold text-slate-800">Inventory Pusat</h1>
            <p className="text-slate-500 text-sm">Silakan masuk ke akun Anda</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="Username" className="block text-xs font-medium text-slate-600">{authenticate ? "Email" : "Username"}</label>
              <input id="Username" title={authenticate ? "Gunakan email akun Firebase" : undefined} type={authenticate ? "email" : "text"}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div>
              <label htmlFor="Password" className="block text-xs font-medium text-slate-600">Password</label>
              <PasswordField id="Password"
                type="password"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 transition shadow-md"
            >
              Masuk
            </button>
          </form>


        </div>

        <p className="mt-3 text-center text-xs text-slate-500">
          Belum punya akun? <Link className="text-indigo-600 font-semibold" to="/register">Daftar</Link>
        </p>
      </div>
    </div>
  );
}
