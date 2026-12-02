// Mini Blog - Express + MongoDB ile Ekle / Listele / Güncelle / Sil
require("dotenv").config();
const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;

if (!MONGO_URI || !JWT_SECRET) {
  console.error("HATA: .env dosyasında MONGO_URI ve JWT_SECRET tanımlı olmalı.");
  process.exit(1);
}

const app = express();
app.use(express.json());
app.use(express.static("public")); // arayüz: public/index.html

const client = new MongoClient(MONGO_URI);
let kullanicilar; // "kullanicilar" koleksiyonu
let yazilar; // "yazilar" koleksiyonu

// ---- Giriş kontrolü (middleware) ----
// İstek başlığındaki token'ı doğrular, kullanıcıyı req.kullanici içine koyar.
function girisGerekli(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    req.kullanici = jwt.verify(token, JWT_SECRET); // { id, kullaniciAdi }
    next();
  } catch {
    res.status(401).json({ hata: "Önce giriş yapmalısın." });
  }
}

// ObjectId geçerli mi?
const gecerliId = (id) => ObjectId.isValid(id);

// ---- Kayıt ol ----
app.post("/api/kayit", async (req, res) => {
  const kullaniciAdi = (req.body.kullaniciAdi || "").trim();
  const parola = req.body.parola || "";

  if (kullaniciAdi.length < 3 || parola.length < 6) {
    return res.status(400).json({ hata: "Kullanıcı adı en az 3, parola en az 6 karakter olmalı." });
  }
  if (await kullanicilar.findOne({ kullaniciAdi })) {
    return res.status(409).json({ hata: "Bu kullanıcı adı alınmış." });
  }

  // Parola düz metin saklanmaz, hash'lenir.
  const parolaHash = await bcrypt.hash(parola, 10);
  await kullanicilar.insertOne({ kullaniciAdi, parolaHash });
  res.status(201).json({ mesaj: "Kayıt başarılı, şimdi giriş yapabilirsin." });
});

// ---- Giriş yap ----
app.post("/api/giris", async (req, res) => {
  const { kullaniciAdi, parola } = req.body;
  const kullanici = await kullanicilar.findOne({ kullaniciAdi });

  if (!kullanici || !(await bcrypt.compare(parola || "", kullanici.parolaHash))) {
    return res.status(401).json({ hata: "Kullanıcı adı veya parola hatalı." });
  }

  const token = jwt.sign({ id: kullanici._id, kullaniciAdi }, JWT_SECRET, { expiresIn: "2h" });
  res.json({ token, kullaniciAdi });
});

// ---- Yazıları listele (herkes görebilir) ----
app.get("/api/yazilar", async (req, res) => {
  const liste = await yazilar.find().sort({ tarih: -1 }).toArray();
  res.json(liste);
});

// ---- Yazı ekle ----
app.post("/api/yazilar", girisGerekli, async (req, res) => {
  const baslik = (req.body.baslik || "").trim();
  const icerik = (req.body.icerik || "").trim();
  if (!baslik || !icerik) {
    return res.status(400).json({ hata: "Başlık ve içerik boş olamaz." });
  }

  const yazi = {
    baslik,
    icerik,
    yazar: req.kullanici.kullaniciAdi,
    yazarId: req.kullanici.id,
    tarih: new Date(),
  };
  const sonuc = await yazilar.insertOne(yazi);
  res.status(201).json({ ...yazi, _id: sonuc.insertedId });
});

// ---- Yazı güncelle (sadece sahibi) ----
app.put("/api/yazilar/:id", girisGerekli, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });

  const baslik = (req.body.baslik || "").trim();
  const icerik = (req.body.icerik || "").trim();
  if (!baslik || !icerik) {
    return res.status(400).json({ hata: "Başlık ve içerik boş olamaz." });
  }

  // Filtre yazarId'yi de içerir: başkasının yazısı eşleşmez.
  const filtre = { _id: new ObjectId(req.params.id), yazarId: req.kullanici.id };
  const sonuc = await yazilar.updateOne(filtre, { $set: { baslik, icerik } });

  if (sonuc.matchedCount === 0) {
    return res.status(404).json({ hata: "Yazı bulunamadı ya da sana ait değil." });
  }
  res.json({ mesaj: "Yazı güncellendi." });
});

// ---- Yazı sil (sadece sahibi) ----
app.delete("/api/yazilar/:id", girisGerekli, async (req, res) => {
  if (!gecerliId(req.params.id)) return res.status(400).json({ hata: "Geçersiz id." });

  const filtre = { _id: new ObjectId(req.params.id), yazarId: req.kullanici.id };
  const sonuc = await yazilar.deleteOne(filtre);

  if (sonuc.deletedCount === 0) {
    return res.status(404).json({ hata: "Yazı bulunamadı ya da sana ait değil." });
  }
  res.json({ mesaj: "Yazı silindi." });
});

// ---- Beklenmeyen hatalar ----
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ hata: "Sunucu hatası." });
});

// ---- Başlat: önce veritabanına bağlan, sonra sunucuyu aç ----
async function baslat() {
  await client.connect();
  const db = client.db("miniblog");
  kullanicilar = db.collection("kullanicilar");
  yazilar = db.collection("yazilar");
  await kullanicilar.createIndex({ kullaniciAdi: 1 }, { unique: true });

  app.listen(PORT, () => console.log(`Sunucu çalışıyor: http://localhost:${PORT}`));
}

baslat().catch((e) => {
  console.error("Veritabanına bağlanılamadı:", e.message);
  process.exit(1);
});
