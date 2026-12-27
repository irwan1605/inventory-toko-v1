# Deploy Inventory Toko ke Vercel

Gunakan PowerShell di folder proyek. Proyek tujuan adalah `inventory-toko-v1` di tim `irwans-projects-3b609aa7`. Aplikasi menggunakan Firebase `inventory-toko-7d94b`.

## Penyiapan pertama

Pasang Node.js, npm, dan Vercel CLI. Pada komputer baru, siapkan `.env.local` berisi `REACT_APP_FIREBASE_CONFIG` dalam satu baris JSON dari konfigurasi Web Firebase. Jangan masukkan kunci privat atau kredensial layanan ke variabel React.

```powershell
Set-Location D:\react_js\inventory-toko-v1
npm.cmd ci
npm.cmd install --global vercel
vercel.cmd login
vercel.cmd whoami
```

## Deploy otomatis dari GitHub

Push ke cabang `main` pada [irwan1605/invrntory-toko-v1](https://github.com/irwan1605/invrntory-toko-v1) memicu build produksi di proyek Vercel `inventory-toko-v1`. Nama repositori GitHub memang berbeda dari nama proyek Vercel. Pastikan `REACT_APP_FIREBASE_CONFIG` terisi di lingkungan Production pada pengaturan Vercel.

```powershell
git status
npm.cmd test -- --watchAll=false --runInBand
git add -p
git diff --cached --stat
git commit -m "Perbarui aplikasi inventori"
git push origin main
```

Tambahkan file baru dengan `git add nama-file` jika diperlukan. Jangan commit file lingkungan, kunci, atau data toko. Periksa [Deployments](https://vercel.com/irwans-projects-3b609aa7/inventory-toko-v1/deployments) sampai commit yang dikirim berstatus Ready, lalu periksa [aplikasi](https://inventory-toko-v1.vercel.app/). Build Git memakai `npm run vercel-build` dan menerbitkan `dist` bersama fungsi di `api`.

## Deploy manual tanpa push

```powershell
npm.cmd test -- --watchAll=false --runInBand
npm.cmd run deploy:prod
```

Pastikan tes lulus sebelum menjalankan perintah kedua. Skrip membuat build baru, memeriksa alamat database, dan mengirim frontend beserta fungsi `api/delete-staff.js`. Skrip mengecualikan file lingkungan, peta sumber, dan spreadsheet stok. Jangan menjalankan deploy dari folder build frontend saja karena fungsi penghapusan tidak ikut terkirim.

Tunggu tulisan `Aliased: https://inventory-toko-v1.vercel.app`. Masuk sebagai Superadmin lalu buka [User Management](https://inventory-toko-v1.vercel.app/user-management). Periksa bahwa daftar akun tampil. Gunakan akun uji ketika memeriksa fitur Hapus karena tindakan ini permanen.

## Jika aturan Realtime Database berubah

Aturan Firebase diterbitkan terpisah. Periksa perubahan dan uji dahulu dengan emulator, lalu jalankan perintah berikut hanya jika aturan perlu diperbarui.

```powershell
firebase.cmd login
firebase.cmd deploy --only database --project inventory-toko-7d94b
```

Izin penghapusan Authentication memakai identitas produksi Vercel yang terikat ke ID proyek dan tim. Jika memindahkan proyek, periksa kembali konfigurasi identitas Google Cloud dan alamat API di `src/pages/AccountAccess.jsx`.
