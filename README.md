# Mini Blog

Express ve MongoDB ile yazılmış, kullanıcı hesabı olan basit bir blog uygulaması.
Nesne Tabanlı Programlama dersi proje ödevidir.

## Özellikler

- Kayıt ol ve giriş yap. Kayıtta bir **güvenlik sorusu** seçilir.
- **Şifremi unuttum:** kullanıcı adı + güvenlik sorusunun cevabıyla yeni parola belirlenir.
- **Hesap ayarları:** mevcut parola girilerek şifre ve güvenlik sorusu değiştirilebilir.
- Giriş yap / Kayıt ol butonları manşetin sağ alt köşesindedir; manşetin sağında yazı, yazar ve beğeni sayıları görünür.
- Üst menü çubuğu yok: blog adı ve altında profil resmi + tam ad ortalanmış durur.
- **Profil sayfası:** profil resmi ekleme/değiştirme/kaldırma, boşluklu **tam ad** ("Adı düzenle" ile değiştirilir, giriş yine kullanıcı adıyla) ve kullanıcının kendi yazıları.
- Yazı **ekleme, düzenleme ve silme** (düzenleme/silme profil sayfasından, sadece yazının sahibi).
- Yazılara yatay **kapak resmi** eklenebilir.
- **Akışta kısa kartlar:** kapak, başlık, kısa özet ve yazar görünür; karta tıklayınca yazının tamamı açılır.
- **Kod blokları:** yazıda ```js ... ``` ile kod bloğu (dil etiketi ve Kopyala butonlu), `satır içi kod` için tek ters tırnak kullanılır.
- Yazıdaki `http://` ve `https://` adresleri tıklanabilir link olur.
- Yazılara **beğeni / beğenmeme** (her kullanıcının bir yazıda tek oyu vardır, tekrar basınca geri alınır).
- Yazıları herkes okuyabilir, yazı yazmak ve oy vermek için giriş gerekir.

## Kullanılan teknolojiler

| Paket | Ne için |
|---|---|
| express | Web sunucusu ve API |
| mongodb | MongoDB resmi sürücüsü |
| bcryptjs | Parola ve güvenlik cevabını şifreleyip (hash) saklamak |
| jsonwebtoken | Giriş sonrası kimlik doğrulama (JWT token) |
| dotenv | Gizli ayarları `.env` dosyasından okumak |

Arayüz ayrı bir framework kullanmaz: `public/` klasöründeki düz HTML, CSS ve JavaScript'ten oluşur.

## Kurulum

1. Bağımlılıkları yükle:
   ```bash
   npm install
   ```
2. `.env.example` dosyasını `.env` adıyla kopyala ve doldur:
   - `MONGO_URI`: MongoDB Atlas (ücretsiz M0) veya yerel MongoDB bağlantı adresi
   - `JWT_SECRET`: Uzun, rastgele bir metin
   - `PORT` (isteğe bağlı): varsayılan 3000
   - `DB_NAME` (isteğe bağlı): varsayılan `miniblog`
3. Çalıştır:
   ```bash
   npm start
   ```
4. Tarayıcıda `http://localhost:3000` adresini aç.

## Dosyalar

| Dosya | Görevi |
|---|---|
| `server.js` | Express sunucusu, tüm API uçları, MongoDB işlemleri |
| `public/index.html` | Sayfa iskeleti (üst menü + içerik alanı) |
| `public/app.js` | Sayfalar (akış, giriş, profil, yazı editörü) ve API çağrıları |
| `public/style.css` | Görünüm |

## API uçları

| Yöntem | Uç | İşlev | Giriş |
|---|---|---|---|
| GET | `/api/sorular` | Güvenlik soruları listesi | Hayır |
| POST | `/api/kayit` | Kayıt ol (soru + cevap dahil) | Hayır |
| POST | `/api/giris` | Giriş yap, token al | Hayır |
| GET | `/api/guvenlik-sorusu/:kullaniciAdi` | Kullanıcının güvenlik sorusu | Hayır |
| POST | `/api/sifre-sifirla` | Cevap doğruysa yeni parola | Hayır |
| GET | `/api/ben` | Giriş yapan kullanıcı bilgisi | Evet |
| PUT | `/api/ben` | Tam adı değiştir | Evet |
| PUT | `/api/ben/parola` | Şifreyi değiştir (mevcut parola gerekir) | Evet |
| PUT | `/api/ben/guvenlik` | Güvenlik sorusunu değiştir (mevcut parola gerekir) | Evet |
| PUT | `/api/ben/avatar` | Profil resmini değiştir / kaldır | Evet |
| GET | `/api/kullanici/:ad/avatar` | Profil resmi | Hayır |
| GET | `/api/istatistik` | Yazı, yazar ve toplam beğeni sayısı | Hayır |
| GET | `/api/yazilar` | Tüm yazılar | Hayır |
| GET | `/api/yazilarim` | Sadece kendi yazılarım | Evet |
| GET | `/api/yazilar/:id` | Tek yazı | Hayır |
| GET | `/api/yazilar/:id/kapak` | Kapak resmi | Hayır |
| POST | `/api/yazilar` | Yazı ekle | Evet |
| PUT | `/api/yazilar/:id` | Yazıyı güncelle (sadece sahibi) | Evet |
| DELETE | `/api/yazilar/:id` | Yazıyı sil (sadece sahibi) | Evet |
| POST | `/api/yazilar/:id/oy` | Beğen / beğenme / oyu geri al | Evet |

Giriş gerektiren isteklerde `Authorization: Bearer <token>` başlığı gönderilir.

## Veritabanı

Veritabanı adı `miniblog`, iki koleksiyon var:

- `kullanicilar`: `{ kullaniciAdi, parolaHash, gorunenAd, soruNo, cevapHash, avatar, avatarVar }`
- `yazilar`: `{ baslik, icerik, kapak, kapakVar, yazar, yazarId, tarih, begenenler, dislikeEdenler }`

Resimler küçültülüp base64 metin olarak MongoDB'de saklanır (ayrı dosya depolama gerekmez).
Tarayıcıda yüklemeden önce canvas ile küçültülür: profil resmi 256x256, kapak 1200x400.

## Güvenlik notları

- Parolalar ve güvenlik cevapları düz metin saklanmaz, `bcryptjs` ile hash'lenir.
- Şifre sıfırlamada tahmini önlemek için bir kullanıcı adına 15 dakikada en fazla 5 deneme hakkı vardır.
- `.env` dosyası GitHub'a gönderilmez (`.gitignore`).
- Yazı içeriği HTML olarak değil metin olarak basılır, bu yüzden HTML/script girilse çalışmaz.
  Linkler sadece `http/https` adreslerinden üretilir ve `rel="noopener"` ile açılır.
- Güncelleme ve silme sorgusunda `yazarId` de filtrelenir; başkasının yazısı değiştirilemez.

## Yapay zeka kullanımı

Bu projenin kodları, yapay zeka asistanı (Claude) yardımıyla hazırlanmıştır. Kodu inceledim,
çalıştırıp test ettim ve mantığını açıklayabilirim.

## Geliştirici

Muhammed Can Harmanşah, [bycan.dev](https://bycan.dev) · [GitHub](https://github.com/bycandev)
