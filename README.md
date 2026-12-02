# Mini Blog

Express ve MongoDB ile yazılmış, kullanıcı kayıt/giriş sistemi olan basit bir blog uygulaması.
Nesne Tabanlı Programlama dersi proje ödevidir.

## Özellikler

- Kayıt ol ve giriş yap (kullanıcı adı + parola)
- Yazıları herkes okuyabilir
- Giriş yapan kullanıcı yazı **ekleyebilir**
- Yazıyı sadece **sahibi** güncelleyebilir veya silebilir

## Kullanılan teknolojiler

| Paket | Ne için |
|---|---|
| express | Web sunucusu ve API |
| mongodb | MongoDB resmi sürücüsü |
| bcryptjs | Parolaları şifreleyip (hash) saklamak |
| jsonwebtoken | Giriş sonrası kimlik doğrulama (JWT token) |
| dotenv | Gizli ayarları `.env` dosyasından okumak |

## Kurulum

1. Bağımlılıkları yükle:
   ```bash
   npm install
   ```
2. `.env.example` dosyasını `.env` adıyla kopyala ve doldur:
   - `MONGO_URI`: MongoDB Atlas (ücretsiz M0) veya yerel MongoDB bağlantı adresi
   - `JWT_SECRET`: Uzun, rastgele bir metin
3. Çalıştır:
   ```bash
   npm start
   ```
4. Tarayıcıda `http://localhost:3000` adresini aç.

## API uçları

| Yöntem | Uç | İşlev | Giriş gerekir mi |
|---|---|---|---|
| POST | `/api/kayit` | Kayıt ol | Hayır |
| POST | `/api/giris` | Giriş yap, token al | Hayır |
| GET | `/api/yazilar` | Yazıları listele | Hayır |
| POST | `/api/yazilar` | Yazı ekle | Evet |
| PUT | `/api/yazilar/:id` | Yazıyı güncelle (sadece sahibi) | Evet |
| DELETE | `/api/yazilar/:id` | Yazıyı sil (sadece sahibi) | Evet |

Giriş gerektiren isteklerde `Authorization: Bearer <token>` başlığı gönderilir.

## Veritabanı

Veritabanı adı `miniblog`, iki koleksiyon var:

- `kullanicilar`: `{ kullaniciAdi, parolaHash }`
- `yazilar`: `{ baslik, icerik, yazar, yazarId, tarih }`

## Güvenlik notları

- Parolalar düz metin olarak saklanmaz, `bcryptjs` ile hash'lenir.
- `.env` dosyası GitHub'a gönderilmez (`.gitignore`).
- Ekrana yazılan içerik `textContent` ile basılır, bu yüzden HTML/script girilse çalışmaz.
- Güncelleme ve silme sorgusunda `yazarId` de filtrelenir; başkasının yazısı değiştirilemez.

## Yapay zeka kullanımı

Bu projenin kodları, yapay zeka asistanı (Claude) yardımıyla hazırlanmıştır. Kodu inceledim, çalıştırıp
test ettim ve mantığını açıklayabilirim.

## Geliştirici

Muhammed Can Harmanşah, [bycan.dev](https://bycan.dev) · [GitHub](https://github.com/bycandev)
