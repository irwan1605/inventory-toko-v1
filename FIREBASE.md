# Inventory Toko

Proyek Firebase inventory-toko-7d94b menggunakan Realtime Database di Singapura.
Aturan database.rules.json telah diterapkan. Data lokal lama tetap terpisah.

1. Buka https://console.firebase.google.com/project/inventory-toko-7d94b/authentication/providers dan aktifkan Email/Password melalui Firebase Authentication standar. Jika diminta beralih ke paket berbayar, hentikan dan tinjau biaya terlebih dahulu.
2. Jalankan npm start, buka /register dan pilih Superadmin. Gunakan satu nilai lengkap dari superadmin-invitations.private.json untuk setiap akun. File ini privat dan dikecualikan dari Git. Jangan unggah ke hosting atau bagikan seluruh file.
3. Jika email sudah terdaftar, masuk lalu masukkan kode di halaman status. Setiap kode hanya dapat digunakan oleh satu UID. Hanya tiga slot yang diterima server. Pengguna biasa tidak mendapat akses inventaris.
4. Untuk mencabut akses, pemilik proyek harus mengganti kode adminInvites/N dengan kode acak baru sebelum menghapus superadmins/N melalui Firebase Console. Jangan menghapus klaim tanpa mengganti kode lama. PIC Admin hanya dapat mengelola nama dan menghapus Admin aktif di toko sendiri. Saat Superadmin masuk, aplikasi melengkapi indeks adminStore untuk akun lama. Pastikan perubahan muncul di cabang modul terkait setelah indikator penyimpanan hilang. Jika ada konflik, salin perubahan yang belum tersimpan lalu muat ulang.

Konfigurasi lokal ada di .env.local. Di lingkungan baru, isi REACT_APP_FIREBASE_CONFIG dengan JSON satu baris dari konfigurasi Firebase Web termasuk databaseURL. Mulai ulang server setelah mengubahnya. Tanpa konfigurasi lengkap, aplikasi menampilkan petunjuk konfigurasi dan tidak membuka halaman transaksi. Masukkan email Firebase di kolom Email.

Modul lama menyimpan string JSON di inventory_cache dengan pemeriksaan konflik. Modul Mila Phone menggunakan cabang terpisah seperti inventory, toko, transfer_barang dan penjualan. Aturan membatasi data operasional pada UID yang terdaftar di superadmins. Cabang users dan adminInvites tidak dapat diakses oleh aplikasi klien. Jangan memindahkan kredensial dari proyek lain.


## Localhost

Jalankan `npm run local` dengan Firebase CLI dan Java 21 atau lebih baru. Buka http://localhost:3060/register?mode=online untuk membuat akun Firebase Authentication dan profil `profiles/<uid>` di proyek inventory-toko-7d94b. Aktifkan Email/Password terlebih dahulu. Tiga pendaftar superadmin pertama mendapat akses penuh tanpa undangan. Gunakan http://localhost:3060/?mode=online untuk login. User Management membaca profil langsung dari proyek yang sama.

Untuk pengujian, buka http://localhost:3060/register?mode=demo. Pilihan mode berlaku di tab tersebut. Tiga akun superadmin pertama di emulator mendapat akses dashboard lokal tanpa kode. Gunakan data uji.

User Management membaca profil dari `profiles` di emulator. Superadmin dapat menyetujui atau mencabut akses Admin dan PIC Admin untuk toko terpilih.

Saat server lokal berjalan, Firebase CLI yang sudah terhubung melalui `firebase login` menyalin UID, email, peran, status dan nomor toko ke `/localhostProfiles` di proyek `inventory-toko-7d94b` jika profil berubah. Salinan satu arah ini tidak menghapus entri lama, tidak memuat kata sandi, dan tidak memberikan akses online. Login dan inventaris lokal tetap terpisah.

Tekan Ctrl+C sekali dan tunggu proses ekspor selesai sebelum menutup terminal. Data tersimpan di .local-firebase/data dan diimpor lagi saat startup. Jangan mengunggah direktori .local-firebase. Jika proses dimatikan paksa, perubahan sejak ekspor terakhir dapat hilang.

Uji batas dengan `node scripts/test-local.cjs` saat emulator berjalan. Pengujian menggunakan namespace acak terpisah dan menghapus akun sementara sesudahnya.
