Untuk memposting otomatis ke profil Facebook pribadi sekaligus grup-grup Facebook, API resmi Meta tidak lagi mengizinkan posting otomatis ke profil pribadi maupun sembarang grup tanpa izin aplikasi khusus/peran admin grup. Alternatif teknis yang umum dipakai adalah browser automation (Playwright/Selenium) dengan jeda waktu wajar agar akun tidak mudah terkena checkpoint atau pembatasan.
Berikut contoh script Python menggunakan Playwright untuk posting ke beranda profil pribadi dan daftar URL grup:
python
import random
import time
from playwright.sync_api import sync_playwright

USER_DATA_DIR = "./fb_profile"  # Menyimpan sesi login agar tidak login ulang terus
POST_TEXT = "Halo semuanya, ada info terbaru hari ini!"
GROUP_URLS = [
    "https://facebook.com",
    "https://facebook.com",
]


def post_to_feed(page, text):
    page.goto("https://www.facebook.com/", wait_until="domcontentloaded")
    time.sleep(random.uniform(4, 7))

    # Klik area "Apa yang Anda pikirkan?" / "What's on your mind?"
    page.locator("div[role='button']:has-text('pikirkan'), div[role='button']:has-text('mind')").first.click()
    time.sleep(2)

    textbox = page.locator("div[role='textbox'][contenteditable='true']").last
    textbox.fill(text)
    time.sleep(1.5)

    # Klik tombol Posting / Post
    page.locator("div[aria-label='Posting'], div[aria-label='Post']").last.click()
    time.sleep(random.uniform(6, 10))


def post_to_group(page, group_url, text):
    page.goto(group_url, wait_until="domcontentloaded")
    time.sleep(random.uniform(4, 7))

    page.locator("div[role='button']:has-text('Tulis sesuatu'), div[role='button']:has-text('Write something')").first.click()
    time.sleep(2)

    textbox = page.locator("div[role='textbox'][contenteditable='true']").last
    textbox.fill(text)
    time.sleep(1.5)

    page.locator("div[aria-label='Posting'], div[aria-label='Post']").last.click()
    time.sleep(random.uniform(6, 10))


def main():
    with sync_playwright() as p:
        # Jalankan headless=False saat pertama kali agar bisa login manual & selesaikan 2FA
        context = p.chromium.launch_persistent_context(
            user_data_dir=USER_DATA_DIR,
            headless=False,
            args=["--disable-blink-features=AutomationControlled"],
        )
        page = context.new_page()

        post_to_feed(page, POST_TEXT)

        for url in GROUP_URLS:
            # Beri jeda panjang antar grup untuk mengurangi risiko spam detection
            time.sleep(random.uniform(25, 45))
            post_to_group(page, url, POST_TEXT)

        context.close()


if __name__ == "__main__":
    main()
Gunakan kode dengan hati-hati.

Cara Menjalankan & Catatan Penting

1. Instalasi:bash
pip install playwright
playwright install chromium
Gunakan kode dengan hati-hati.
2. Login awal: Jalankan skrip sekali, login manual ke akun Facebook di jendela browser yang terbuka, lalu tutup setelah masuk. Sesi akan tersimpan di folder ./fb_profile.
3. Selektor UI Facebook: Facebook sering mengubah label/struktur tombol dan bahasa antarmuka (ID vs EN). Jika klik gagal, sesuaikan teks pada .has-text(...) atau aria-label.
4. Risiko akun: Posting massal atau terlalu cepat ke banyak grup bisa memicu pembatasan sementara dari Facebook. Gunakan jeda acak dan batasi jumlah grup per sesi.
Sebagai referensi tambahan, kamu juga bisa melihat contoh pendekatan otomatisasi serupa di repositori AutopostGroupFB atau autopost-facebook-group, atau memakai fitur Menjadwalkan postingan bawaan grup bila hanya butuh penjadwalan dasar.
Kalau mau disesuaikan lebih lanjut, beri tahu:
• Bahasa antarmuka FB yang dipakai (Indonesia atau Inggris)
• Jenis konten (teks saja, gambar, atau link)
• Jumlah grup dan frekuensi posting per hari
Supaya selektor elemen dan pengaturan jeda/lampiran di skrip bisa langsung disesuaikan.
