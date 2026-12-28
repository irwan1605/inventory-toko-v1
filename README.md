# Inventory Toko

Aplikasi web untuk mengelola stok, penjualan, dan akses pengguna di 12 toko Mila Shop. Tim pusat dapat memantau persediaan dan laporan lintas toko. Staf toko hanya dapat membuka ruang kerja toko yang disetujui Superadmin.

[Masuk](https://inventory-toko-v1.vercel.app/) · [Daftar akun](https://inventory-toko-v1.vercel.app/register) · [User Management](https://inventory-toko-v1.vercel.app/user-management) · [Panduan deploy](DEPLOY.md)

## Fitur dan hak akses

| Peran | Yang dapat dilakukan |
| --- | --- |
| Superadmin | Membuka dashboard pusat dan toko, mengelola data master, stok, pembelian, transfer, laporan, serta akun staf. |
| PIC Admin | Akses yang sama dengan Admin, serta melihat, mengedit nama dan menghapus Admin aktif di toko sendiri melalui User Management. |
| Admin | Dashboard Toko, penjualan, stok opname, tujuh laporan dan Transfer Gudang untuk toko sendiri. Hanya toko penerima yang dapat menyetujui atau menolak transfer sebagai staf. |

Saat mendaftar, **PIC Admin** dan **Admin** memilih nama toko. Profil muncul di **User Management** dengan status **Menunggu**. Superadmin memeriksa peran dan toko sebelum memilih **Setujui**. Setelah disetujui, staf dapat masuk dengan email dan kata sandi yang sama di perangkat lain.

Superadmin dapat mengedit penugasan, mencabut akses, atau menghapus akun staf. **Hapus** menghapus akun dari Firebase Authentication dan profil dari Realtime Database. Setelah berhasil, email dapat didaftarkan ulang. Riwayat transaksi tetap tersimpan.

> [!WARNING]
> Tiga pendaftar Superadmin pertama mendapat akses penuh tanpa undangan. Selama masih ada slot kosong, siapa pun yang dapat membuka pendaftaran bisa mengambilnya. Setelah tiga slot terisi, formulir hanya menampilkan PIC Admin dan Admin.

## Menjalankan aplikasi di localhost

Gunakan Git, Node.js 22, dan npm. Contoh berikut menggunakan PowerShell. Jika repositori sudah ada di komputer, langsung buka folder proyek dan jalankan `npm.cmd ci`.

```powershell
git clone https://github.com/irwan1605/inventory-toko-v1.git
Set-Location inventory-toko-v1
npm.cmd ci
```

### Opsi A — Menggunakan Firebase online

Gunakan opsi ini jika akun yang didaftarkan di localhost juga harus bisa masuk di Vercel. **Perubahan data akan langsung memengaruhi proyek online** jika keduanya menggunakan konfigurasi Firebase yang sama.

1. Di Firebase Console, buka **Project settings → General → Your apps** dan pilih aplikasi Web. Pastikan metode **Email/Password** aktif di Authentication.
2. Buat file `.env.local` di folder yang sama dengan `package.json`. Salin konfigurasi Web Firebase sebagai JSON satu baris. Ganti semua nilai contoh di bawah dengan nilai dari proyek Anda.
3. Jalankan server dan buka [localhost:3000](http://localhost:3000/) atau alamat yang tercetak di terminal.

```dotenv
REACT_APP_FIREBASE_CONFIG={"apiKey":"API_KEY_WEB","authDomain":"AUTH_DOMAIN","projectId":"PROJECT_ID","databaseURL":"URL_REALTIME_DATABASE","appId":"APP_ID"}
```

```powershell
npm.cmd start
```

Mulai ulang server setelah mengubah `.env.local`. Variabel `REACT_APP_*` masuk ke dalam aplikasi browser. Jangan menyimpan kunci privat, token administratif, atau kata sandi di dalamnya. Jangan commit `.env.local`.

### Opsi B — Menggunakan emulator Firebase

Untuk menguji alur pendaftaran tanpa memakai slot Superadmin produksi, pasang Java 21 atau lebih baru dan Firebase CLI.

```powershell
npm.cmd install --global firebase-tools
npm.cmd run local
```

Buka [pendaftaran demo](http://localhost:3060/register?mode=demo) atau [login demo](http://localhost:3060/?mode=demo). Gunakan parameter `?mode=demo` secara eksplisit karena port 3060 juga mendukung mode online. Akun emulator tidak dapat dipakai untuk login di Vercel.

> [!IMPORTANT]
> Gunakan data fiktif. Jika Firebase CLI sudah login dan memiliki izin, skrip lokal menyalin UID, email, peran, status, dan nomor toko ke `/localhostProfiles` di Firebase online. Kata sandi tidak ikut disalin.

Hentikan server dengan **Ctrl+C** dan tunggu ekspor data selesai. Lihat [panduan Firebase](FIREBASE.md) untuk rincian penyimpanan lokal.

## Pengujian

Jalankan tes aplikasi dari folder proyek.

```powershell
npm.cmd test -- --watchAll=false --runInBand
```

Untuk menguji batas Superadmin, persetujuan staf, pembatasan toko, dan pendaftaran ulang email, biarkan emulator berjalan lalu jalankan `node scripts/test-local.cjs` di terminal kedua. Skrip menggunakan akun sementara dan database uji terpisah.

## Deploy otomatis ke Vercel

Repositori [irwan1605/inventory-toko-v1](https://github.com/irwan1605/inventory-toko-v1) sudah terhubung ke proyek Vercel `inventory-toko-v1`. Setiap push yang membawa commit baru ke `main` memicu build produksi. Konfigurasi Firebase untuk Production diatur di Vercel, terpisah dari `.env.local`.

Setelah tes lulus, tinjau perubahan dan pilih yang ingin dipublikasikan. Untuk file baru, gunakan `git add nama-file` sebelum commit.

```powershell
git branch --show-current
git status
git add -p
git diff --cached --stat
git commit -m "Perbarui fitur inventori"
git push origin main
```

Pastikan cabang aktif adalah `main` sebelum commit. Jika bekerja di cabang lain, gabungkan perubahan ke `main` melalui pull request.

1. Buka [Vercel Deployments](https://vercel.com/irwans-projects-3b609aa7/inventory-toko-v1/deployments) dan cocokkan commit terbaru.
2. Tunggu status **Ready**. Vercel menjalankan `npm run vercel-build`, menerbitkan frontend dari `dist`, dan menyertakan fungsi `api/delete-staff.js`.
3. Periksa [aplikasi produksi](https://inventory-toko-v1.vercel.app/) dan [halaman pendaftaran](https://inventory-toko-v1.vercel.app/register).

Jika build gagal, buka **Build Logs** pada deployment tersebut. Periksa `REACT_APP_FIREBASE_CONFIG` di lingkungan **Production** jika ada pesan konfigurasi Firebase. Perubahan aturan Realtime Database perlu diterbitkan terpisah. Lihat [DEPLOY.md](DEPLOY.md) untuk langkah tersebut dan alternatif deploy manual.

## Teknologi

- React 18, React Router, dan Tailwind CSS untuk antarmuka.
- Firebase Authentication dan Realtime Database untuk akun, profil, dan data toko.
- Vercel Functions dan Google Cloud Workload Identity Federation untuk penghapusan akun staf tanpa menyimpan kunci privat di frontend.
