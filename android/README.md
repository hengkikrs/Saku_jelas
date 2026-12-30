# CuanChill untuk Android

Aplikasi ini membuka https://cuanchill.pages.dev layar penuh memakai Chrome di HP (Trusted Web Activity).
Isinya selalu versi terbaru situs, jadi APK baru hanya perlu dibuat bila nama, ikon, warna, atau alamatnya berubah.

## Membuat APK

1. Taruh `kunci.properties` di folder ini, berisi `berkas` (alamat berkas `.jks`), `sandi`, dan `alias`.
   Kunci dan sandinya tidak disimpan di repo.
2. Naikkan `versionCode` dan `versionName` di `app/build.gradle`.
3. Jalankan `./gradlew assembleRelease`, lalu salin `app/build/outputs/apk/release/app-release.apk` ke `public/cuanchill.apk`.

Kuncinya harus selalu sama. Dengan kunci lain, HP menolak pembaruannya dan aplikasi lama harus dihapus dulu.

## Bila kunci atau alamat berubah

Sidik SHA-256 kunci harus tercatat di `public/.well-known/assetlinks.json` situs yang dibuka. Tanpa itu aplikasi tetap
jalan, tetapi bilah alamat Chrome terlihat. Bila diterbitkan di Play Store, tambahkan juga sidik kunci milik Google yang
ada di Play Console (Integritas aplikasi).
