// Mini Blog - Express + MongoDB
// Kayıt/giriş, güvenlik sorusuyla şifre sıfırlama, profil resmi,
// kapak resimli yazılar (ekle / listele / güncelle / sil) ve beğeni-beğenmeme.
require("dotenv").config();
const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const DB_NAME = process.env.DB_NAME || "miniblog"; // test için farklı veritabanı verilebilir

if (!MONGO_URI || !JWT_SECRET) {
  console.error("HATA: .env dosyasında MONGO_URI ve JWT_SECRET tanımlı olmalı.");
  process.exit(1);
}

// Kayıt sırasında seçilebilecek güvenlik soruları
const SORULAR = [
  "İlk evcil hayvanınızın adı neydi?",
  "İlkokul öğretmeninizin soyadı nedir?",
  "Doğduğunuz şehir neresidir?",
  "En sevdiğiniz yemek nedir?",
  "Çocukluk lakabınız nedir?",
];

const app = express();
app.use(express.json({ limit: "2mb" })); // resimler küçültülmüş base64 olarak gelir
// Arayüz dosyaları her istekte "değişti mi" diye sorulur (eski dosya önbellekte takılmasın).
app.use(express.static("public", { setHeaders: (res) => res.set("Cache-Control", "no-cache") }));

const client = new MongoClient(MONGO_URI);
let kullanicilar; // "kullanicilar" koleksiyonu
let yazilar; // "yazilar" koleksiyonu

// ---------- Yardımcı fonksiyonlar ----------

// Giriş zorunlu: token'ı doğrular, kullanıcıyı req.kullanici içine koyar.
function girisGerekli(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    req.kullanici = jwt.verify(token, JWT_SECRET); // { id, kullaniciAdi }
    next();
  } catch {
    res.status(401).json({ hata: "Önce giriş yapmalısın." });
  }
}

// Giriş isteğe bağlı: token varsa kullanıcıyı tanır, yoksa devam eder.
function girisOpsiyonel(req, res, next) {
  try {
    req.kullanici = jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET);
  } catch {}
  next();
}

const gecerliId = (id) => ObjectId.isValid(id);

// Cevaplar büyük/küçük harf ve boşluktan etkilenmesin diye düzeltilir.
const cevapDuzelt = (c) => String(c || "").trim().toLocaleLowerCase("tr");

// Resim base64 (data URL) olarak saklanır. Biçimi ve boyutu kontrol edilir.
function resimGecerli(r) {
  return typeof r === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(r) && r.length <= 600000;
}

// Saklanan base64 resmi gerçek resim olarak gönderir.
function resimGonder(res, dataUrl) {
  const m = (dataUrl || "").match(/^data:(image\/\w+);base64,(.+)$/);
  if (!m) return res.status(404).end();
  res.set("Content-Type", m[1]);
  res.set("Cache-Control", "no-cache"); // her seferinde "değişti mi" diye sorar
  res.send(Buffer.from(m[2], "base64"));
}

// Şifre sıfırlamada tahmin saldırısını önlemek için: 15 dakikada en fazla 5 deneme.
const denemeler = new Map();
function denemeHakki(ad) {
  const simdi = Date.now();
  let d = denemeler.get(ad);
  if (!d || d.bitis < simdi) {
    d = { sayi: 0, bitis: simdi + 15 * 60 * 1000 };
    denemeler.set(ad, d);
  }
  return ++d.sayi <= 5;
}

// Veritabanındaki yazıyı arayüzün kullanacağı hâle getirir
// (beğenenlerin listesi yerine sayıları, kapak resmi yerine var/yok bilgisi gönderilir).
// Akışta tam metin yerine kısa özet gösterilir: kod blokları atılır, ilk 140 karakter alınır.
function ozetle(icerik) {
  const duz = icerik.replace(/```[\s\S]*?```/g, " ").replace(/`/g, "").replace(/\s+/g, " ").trim();
  return duz.length > 140 ? duz.slice(0, 140).trimEnd() + "…" : duz;
}

// tam=true ise yazının tüm içeriği de gönderilir (yazı sayfası ve düzenleme için).
async function yazilariHazirla(liste, kullanici, tam = false) {
  const idler = [...new Set(liste.map((y) => y.yazarId))].map((id) => new ObjectId(id));
  const yazarlar = await kullanicilar.find({ _id: { $in: idler } }, { projection: { avatarVar: 1, gorunenAd: 1 } }).toArray();
  const avatarluYazarlar = new Set(yazarlar.filter((u) => u.avatarVar).map((u) => u._id.toString()));
  const gorunenAdlar = new Map(yazarlar.map((u) => [u._id.toString(), u.gorunenAd]));

  return liste.map((y) => {
    const begenenler = y.begenenler || [];
    const dislikeEdenler = y.dislikeEdenler || [];
    let benimOyum = null;
    if (kullanici && begenenler.includes(kullanici.id)) benimOyum = "begeni";
    if (kullanici && dislikeEdenler.includes(kullanici.id)) benimOyum = "dislike";
    return {
      _id: y._id,
      baslik: y.baslik,
      ...(tam ? { icerik: y.icerik } : {}),
      ozet: ozetle(y.icerik),
      okumaDk: Math.max(1, Math.round(y.icerik.split(/\s+/).length / 200)), // dakikada ~200 kelime
      kapakVar: !!y.kapakVar,
      yazar: y.yazar, // kullanıcı adı (sahiplik kontrolü için)
      yazarAd: gorunenAdlar.get(y.yazarId) || y.yazar, // ekranda gösterilen tam ad
      yazarAvatarVar: avatarluYazarlar.has(y.yazarId),
      tarih: y.tarih,
      begeni: begenenler.length,
      dislike: dislikeEdenler.length,
      benimOyum,
    };
  });
}

const LISTE_ALANLARI = { projection: { kapak: 0 } }; // listede büyük resmi çekme

// ---------- Kayıt / giriş / şifre sıfırlama ----------

app.get("/api/sorular", (req, res) => res.json(SORULAR));

app.post("/api/kayit", async (req, res) => {
  const kullaniciAdi = (req.body.kullaniciAdi || "").trim();
  const parola = req.body.parola || "";
  const soruNo = Number(req.body.soruNo);
  const cevap = cevapDuzelt(req.body.cevap);

  if (!/^[\wçğıöşüÇĞİÖŞÜ]{3,20}$/.test(kullaniciAdi)) {
    return res.status(400).json({ hata: "Kullanıcı adı 3-20 karakter olmalı (harf, rakam, _)." });
  }
  if (parola.length < 6) return res.status(400).json({ hata: "Parola en az 6 karakter olmalı." });
  if (!Number.isInteger(soruNo) || soruNo < 0 || soruNo >= SORULAR.length) {
    return res.status(400).json({ hata: "Bir güvenlik sorusu seçmelisin." });
  }
  if (cevap.length < 2) return res.status(400).json({ hata: "Güvenlik sorusunu cevaplamalısın." });

  if (await kullanicilar.findOne({ kullaniciAdi })) {
    return res.status(409).json({ hata: "Bu kullanıcı adı alınmış." });
  }

  // Parola ve güvenlik cevabı düz metin saklanmaz, hash'lenir.
  await kullanicilar.insertOne({
    kullaniciAdi,
    parolaHash: await bcrypt.hash(parola, 10),
    soruNo,
    cevapHash: await bcrypt.hash(cevap, 10),
    avatarVar: false,
  });
  res.status(201).json({ mesaj: "Kayıt başarılı, şimdi giriş yapabilirsin." });
});

app.post("/api/giris", async (req, res) => {
  const { kullaniciAdi, parola } = req.body;
  const kullanici = await kullanicilar.findOne({ kullaniciAdi });

  if (!kullanici || !(await bcrypt.compare(parola || "", kullanici.parolaHash))) {
    return res.status(401).json({ hata: "Kullanıcı adı veya parola hatalı." });
  }

  const token = jwt.sign({ id: kullanici._id, kullaniciAdi }, JWT_SECRET, { expiresIn: "2h" });
  res.json({ token, kullaniciAdi });
});

// Şifremi unuttum 1. adım: kullanıcının güvenlik sorusunu getir
app.get("/api/guvenlik-sorusu/:kullaniciAdi", async (req, res) => {
  const kullanici = await kullanicilar.findOne({ kullaniciAdi: req.params.kullaniciAdi });
  if (!kullanici || kullanici.soruNo === undefined) {
    return res.status(404).json({ hata: "Bu kullanıcı için güvenlik sorusu bulunamadı." });
  }
  res.json({ soru: SORULAR[kullanici.soruNo] });
});

// Şifremi unuttum 2. adım: cevap doğruysa yeni parolayı kaydet
app.post("/api/sifre-sifirla", async (req, res) => {
  const { kullaniciAdi, yeniParola } = req.body;
  if (!denemeHakki(kullaniciAdi)) {
    return res.status(429).json({ hata: "Çok fazla deneme. 15 dakika sonra tekrar dene." });
  }
  if ((yeniParola || "").length < 6) return res.status(400).json({ hata: "Yeni parola en az 6 karakter olmalı." });

  const kullanici = await kullanicilar.findOne({ kullaniciAdi });
  if (!kullanici || !kullanici.cevapHash || !(await bcrypt.compare(cevapDuzelt(req.body.cevap), kullanici.cevapHash))) {
    return res.status(401).json({ hata: "Cevap yanlış." });
  }

  await kullanicilar.updateOne({ _id: kullanici._id }, { $set: { parolaHash: await bcrypt.hash(yeniParola, 10) } });
  res.json({ mesaj: "Parolan değişti, yeni parolayla giriş yapabilirsin." });
});

// ---------- Profil ----------

app.get("/api/ben", girisGerekli, async (req, res) => {
  const k = await kullanicilar.findOne({ _id: new ObjectId(req.kullanici.id) });
  if (!k) return res.status(401).json({ hata: "Kullanıcı bulunamadı." });
  res.json({ kullaniciAdi: k.kullaniciAdi, gorunenAd: k.gorunenAd || k.kullaniciAdi, avatarVar: !!k.avatarVar });
});

// Tam adı değiştir (boşluk ve Türkçe karakter serbest, en fazla 40 karakter)
app.put("/api/ben", girisGerekli, async (req, res) => {
  const gorunenAd = (req.body.gorunenAd || "").trim().replace(/\s+/g, " ");
  if (gorunenAd.length < 2 || gorunenAd.length > 40) {
    return res.status(400).json({ hata: "Ad 2-40 karakter arasında olmalı." });
  }
  await kullanicilar.updateOne({ _id: new ObjectId(req.kullanici.id) }, { $set: { gorunenAd } });
  res.json({ gorunenAd });
});

// Profil resmini değiştir (avatar: data URL) ya da kaldır (avatar: null)
app.put("/api/ben/avatar", girisGerekli, async (req, res) => {
  const { avatar } = req.body;
  if (avatar !== null && !resimGecerli(avatar)) {
    return res.status(400).json({ hata: "Geçersiz veya çok büyük resim." });
  }
  await kullanicilar.updateOne(
    { _id: new ObjectId(req.kullanici.id) },
    { $set: { avatar: avatar, avatarVar: avatar !== null } }
  );
  res.json({ mesaj: avatar ? "Profil resmi güncellendi." : "Profil resmi kaldırıldı." });
});

// Giriş yapmış kullanıcıyı ve mevcut parolasını doğrular (parola/güvenlik sorusu değişikliği öncesi).
// Yanlış parolada 401 yerine 403 döner; 401 "oturum bitti" anlamına gelir.
async function parolaDogrula(req, res, parola) {
  const k = await kullanicilar.findOne({ _id: new ObjectId(req.kullanici.id) });
  if (!k || !(await bcrypt.compare(parola || "", k.parolaHash))) {
    res.status(403).json({ hata: "Mevcut parola yanlış." });
    return null;
  }
  return k;
}

// Parolayı değiştir
app.put("/api/ben/parola", girisGerekli, async (req, res) => {
  const k = await parolaDogrula(req, res, req.body.eskiParola);
  if (!k) return;
  if ((req.body.yeniParola || "").length < 6) return res.status(400).json({ hata: "Yeni parola en az 6 karakter olmalı." });
  await kullanicilar.updateOne({ _id: k._id }, { $set: { parolaHash: await bcrypt.hash(req.body.yeniParola, 10) } });
  res.json({ mesaj: "Parolan değişti." });
});

// Güvenlik sorusunu ve cevabını değiştir
app.put("/api/ben/guvenlik", girisGerekli, async (req, res) => {
  const k = await parolaDogrula(req, res, req.body.parola);
  if (!k) return;
  const soruNo = Number(req.body.soruNo);
  const cevap = cevapDuzelt(req.body.cevap);
  if (!Number.isInteger(soruNo) || soruNo < 0 || soruNo >= SORULAR.length) {
    return res.status(400).json({ hata: "Bir güvenlik sorusu seçmelisin." });
  }
  if (cevap.length < 2) return res.status(400).json({ hata: "Güvenlik sorusunu cevaplamalısın." });
  await kullanicilar.updateOne({ _id: k._id }, { $set: { soruNo, cevapHash: await bcrypt.hash(cevap, 10) } });
  res.json({ mesaj: "Güvenlik sorun güncellendi." });
});

app.get("/api/kullanici/:ad/avatar", async (req, res) => {
  const k = await kullanicilar.findOne({ kullaniciAdi: req.params.ad });
  if (!k || !k.avatar) return res.status(404).end();
  resimGonder(res, k.avatar);
});

// ---------- Yazılar ----------

// Manşette gösterilen kısa bilgiler: yazı, yazar ve toplam beğeni sayısı
app.get("/api/istatistik", async (req, res) => {
  const [s] = await yazilar.aggregate([{
    $group: {
      _id: null,
      yazi: { $sum: 1 },
      yazarlar: { $addToSet: "$yazarId" },
      begeni: { $sum: { $size: { $ifNull: ["$begenenler", []] } } },
    },
  }]).toArray();
  res.json({ yazi: s ? s.yazi : 0, yazar: s ? s.yazarlar.length : 0, begeni: s ? s.begeni : 0 });
});

// Tüm yazılar (herkes görebilir)
app.get("/api/yazilar", girisOpsiyonel, async (req, res) => {
  const liste = await yazilar.find({}, LISTE_ALANLARI).sort({ tarih: -1 }).toArray();
  res.json(await yazilariHazirla(liste, req.kullanici));
});

// Sadece giriş yapan kullanıcının yazıları (profil sayfası için)
app.get("/api/yazilarim", girisGerekli, async (req, res) => {
  const liste = await yazilar.find({ yazarId: req.kullanici.id }, LISTE_ALANLARI).sort({ tarih: -1 }).toArray();
  res.json(await yazilariHazirla(liste, req.kullanici));
});

// Tek yazı (düzenleme sayfası için)
app.get("/api/yazilar/:id", girisOpsiyonel, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });
  const y = await yazilar.findOne({ _id: new ObjectId(req.params.id) }, LISTE_ALANLARI);
  if (!y) return res.status(404).json({ hata: "Yazı bulunamadı." });
  res.json((await yazilariHazirla([y], req.kullanici, true))[0]);
});

// Kapak resmi
app.get("/api/yazilar/:id/kapak", async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).end();
  const y = await yazilar.findOne({ _id: new ObjectId(req.params.id) }, { projection: { kapak: 1 } });
  if (!y || !y.kapak) return res.status(404).end();
  resimGonder(res, y.kapak);
});

// Yazı ekle
app.post("/api/yazilar", girisGerekli, async (req, res) => {
  const baslik = (req.body.baslik || "").trim();
  const icerik = (req.body.icerik || "").trim();
  const kapak = req.body.kapak || null;
  if (!baslik || !icerik) return res.status(400).json({ hata: "Başlık ve içerik boş olamaz." });
  if (kapak && !resimGecerli(kapak)) return res.status(400).json({ hata: "Geçersiz veya çok büyük kapak resmi." });

  const sonuc = await yazilar.insertOne({
    baslik,
    icerik,
    kapak,
    kapakVar: !!kapak,
    yazar: req.kullanici.kullaniciAdi,
    yazarId: req.kullanici.id,
    tarih: new Date(),
    begenenler: [],
    dislikeEdenler: [],
  });
  res.status(201).json({ _id: sonuc.insertedId });
});

// Yazı güncelle (sadece sahibi). kapak: gönderilmezse aynı kalır, null ise kaldırılır.
app.put("/api/yazilar/:id", girisGerekli, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });

  const baslik = (req.body.baslik || "").trim();
  const icerik = (req.body.icerik || "").trim();
  if (!baslik || !icerik) return res.status(400).json({ hata: "Başlık ve içerik boş olamaz." });

  const guncelle = { baslik, icerik };
  if (req.body.kapak !== undefined) {
    if (req.body.kapak !== null && !resimGecerli(req.body.kapak)) {
      return res.status(400).json({ hata: "Geçersiz veya çok büyük kapak resmi." });
    }
    guncelle.kapak = req.body.kapak;
    guncelle.kapakVar = req.body.kapak !== null;
  }

  // Filtre yazarId'yi de içerir: başkasının yazısı eşleşmez.
  const filtre = { _id: new ObjectId(req.params.id), yazarId: req.kullanici.id };
  const sonuc = await yazilar.updateOne(filtre, { $set: guncelle });
  if (sonuc.matchedCount === 0) return res.status(404).json({ hata: "Yazı bulunamadı ya da sana ait değil." });
  res.json({ mesaj: "Yazı güncellendi." });
});

// Yazı sil (sadece sahibi)
app.delete("/api/yazilar/:id", girisGerekli, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });

  const filtre = { _id: new ObjectId(req.params.id), yazarId: req.kullanici.id };
  const sonuc = await yazilar.deleteOne(filtre);
  if (sonuc.deletedCount === 0) return res.status(404).json({ hata: "Yazı bulunamadı ya da sana ait değil." });
  res.json({ mesaj: "Yazı silindi." });
});

// Beğen / beğenme. oy: "begeni", "dislike" ya da null (oyu geri al).
// Her kullanıcının bir yazıda tek oyu olur.
app.post("/api/yazilar/:id/oy", girisGerekli, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });
  const { oy } = req.body;
  if (oy !== null && oy !== "begeni" && oy !== "dislike") return res.status(400).json({ hata: "Geçersiz oy." });

  const _id = new ObjectId(req.params.id);
  const uid = req.kullanici.id;
  if (!(await yazilar.findOne({ _id }, { projection: { _id: 1 } }))) {
    return res.status(404).json({ hata: "Yazı bulunamadı." });
  }

  await yazilar.updateOne({ _id }, { $pull: { begenenler: uid, dislikeEdenler: uid } }); // önce eski oyu sil
  if (oy === "begeni") await yazilar.updateOne({ _id }, { $addToSet: { begenenler: uid } });
  if (oy === "dislike") await yazilar.updateOne({ _id }, { $addToSet: { dislikeEdenler: uid } });

  const y = await yazilar.findOne({ _id }, LISTE_ALANLARI);
  res.json((await yazilariHazirla([y], req.kullanici, true))[0]);
});

// ---------- Hatalar ----------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ hata: err.status === 413 ? "Resim çok büyük." : "Sunucu hatası." });
});

// ---------- Başlat: önce veritabanına bağlan, sonra sunucuyu aç ----------
async function baslat() {
  await client.connect();
  const db = client.db(DB_NAME);
  kullanicilar = db.collection("kullanicilar");
  yazilar = db.collection("yazilar");
  await kullanicilar.createIndex({ kullaniciAdi: 1 }, { unique: true });

  app.listen(PORT, () => console.log(`Sunucu çalışıyor: http://localhost:${PORT} (veritabanı: ${DB_NAME})`));
}

baslat().catch((e) => {
  console.error("Veritabanına bağlanılamadı:", e.message);
  process.exit(1);
});
