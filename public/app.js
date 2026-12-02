// Mini Blog arayüzü: tek sayfa, adres çubuğundaki #/... kısmına göre sayfa çizilir.
//   #/            akış (tüm yazılar)
//   #/giris       giriş / kayıt / şifremi unuttum
//   #/profil      profil resmi + yazılarım (düzenle / sil burada)
//   #/yaz         yeni yazı        #/yaz/ID   yazıyı düzenle

let token = localStorage.getItem("token");
let ben = null; // giriş yapan kullanıcı: { kullaniciAdi, avatarVar }
let avatarSurum = Date.now(); // profil resmi değişince tarayıcı önbelleğini yenilemek için

const sayfa = document.getElementById("sayfa");

// ---------- Yardımcılar ----------

// Güvenli element oluşturma: metinler textContent gibi eklenir, HTML olarak yorumlanmaz.
function el(etiket, ozellikler = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [ad, deger] of Object.entries(ozellikler)) {
    if (ad === "class") e.className = deger;
    else if (ad.startsWith("on") || ad === "value") e[ad] = deger;
    else e.setAttribute(ad, deger);
  }
  e.append(...cocuklar.filter((c) => c !== null && c !== false && c !== undefined));
  return e;
}

// Sunucuya istek atar. Hata varsa mesajıyla birlikte Error fırlatır.
async function api(yol, yontem = "GET", govde) {
  const basliklar = { "Content-Type": "application/json" };
  if (token) basliklar.Authorization = "Bearer " + token;
  const yanit = await fetch(yol, {
    method: yontem,
    headers: basliklar,
    body: govde !== undefined ? JSON.stringify(govde) : undefined,
  });
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) {
    if (yanit.status === 401 && token) oturumuKapat(); // token süresi dolmuş olabilir
    throw new Error(veri.hata || "Bir hata oluştu.");
  }
  return veri;
}

const tarihYaz = (t) => new Date(t).toLocaleString("tr-TR");

// Profil resmi varsa resmi, yoksa adın baş harfini gösterir.
// ad: ekranda görünen ad (baş harf için), kullaniciAdi: resmi bulmak için.
function avatarCiz(ad, resimVar, boyut, kullaniciAdi) {
  if (resimVar) {
    return el("img", {
      class: "avatar", width: boyut, height: boyut, alt: ad,
      src: `/api/kullanici/${encodeURIComponent(kullaniciAdi)}/avatar?v=${avatarSurum}`,
    });
  }
  return el("span", { class: "avatar-harf", style: `width:${boyut}px;height:${boyut}px;font-size:${boyut * 0.45}px` },
    ad[0].toLocaleUpperCase("tr"));
}

// Düz metni çizer: `satır içi kod` ve http/https adresleri (tıklanabilir link) işlenir.
function metinCiz(metin) {
  const kutu = el("p", { class: "metin" });
  metin.split(/(`[^`\n]+`|https?:\/\/[^\s`]+)/g).forEach((parca, i) => {
    if (i % 2 === 0) return kutu.append(parca); // çift sıralar normal metin, tek sıralar özel parça
    if (parca.startsWith("`")) return kutu.append(el("code", { class: "satir-kod" }, parca.slice(1, -1)));
    const noktalama = (parca.match(/[.,;:!?)\]]+$/) || [""])[0]; // cümle sonu işaretini linke katma
    const adres = parca.slice(0, parca.length - noktalama.length);
    kutu.append(el("a", { href: adres, target: "_blank", rel: "noopener noreferrer nofollow" }, adres), noktalama);
  });
  return kutu;
}

// Yazı içeriğini çizer. ```dil ... ``` arasındaki kısımlar kod bloğu olur (kopyala butonlu).
function icerikCiz(icerik) {
  const kutu = el("div", { class: "icerik" });
  icerik.split(/```([\w+#-]*)\n?([\s\S]*?)```/g).forEach((parca, i, hepsi) => {
    // split sonucu: [metin, dil, kod, metin, dil, kod, ..., metin]
    if (i % 3 === 0) { if (parca.trim()) kutu.append(metinCiz(parca.trim())); return; }
    if (i % 3 === 1) return; // dil adı, kod parçasıyla birlikte işlenir
    const kod = parca.replace(/\n$/, "");
    const dil = hepsi[i - 1];
    const kopyala = el("button", { class: "kopyala", type: "button" }, "Kopyala");
    kopyala.onclick = async () => {
      try { await navigator.clipboard.writeText(kod); kopyala.textContent = "Kopyalandı ✓"; }
      catch { kopyala.textContent = "Kopyalanamadı"; }
      setTimeout(() => (kopyala.textContent = "Kopyala"), 1500);
    };
    kutu.append(el("div", { class: "kod-blok" },
      el("div", { class: "kod-ust" }, el("span", {}, dil || "kod"), kopyala),
      el("pre", {}, el("code", {}, kod))));
  });
  return kutu;
}

// Seçilen resmi genişlik x yükseklik boyutuna kırpıp küçültür, JPEG data URL döndürür.
function resimKucult(dosya, genislik, yukseklik) {
  return new Promise((coz, reddet) => {
    const resim = new Image();
    resim.onload = () => {
      const tuval = document.createElement("canvas");
      tuval.width = genislik;
      tuval.height = yukseklik;
      const oran = Math.max(genislik / resim.width, yukseklik / resim.height); // alanı dolduracak kadar büyüt
      const w = resim.width * oran, h = resim.height * oran;
      tuval.getContext("2d").drawImage(resim, (genislik - w) / 2, (yukseklik - h) / 2, w, h);
      URL.revokeObjectURL(resim.src);
      coz(tuval.toDataURL("image/jpeg", 0.8));
    };
    resim.onerror = () => reddet(new Error("Resim okunamadı."));
    resim.src = URL.createObjectURL(dosya);
  });
}

// ---------- Oturum ----------

async function benYukle() {
  ben = token ? await api("/api/ben") : null;
}

function oturumuKapat() {
  token = null;
  ben = null;
  localStorage.removeItem("token");
  menuCiz();
  if (location.hash !== "#/giris") location.hash = "#/giris";
}

function menuCiz() {
  const sag = document.getElementById("menuSag");
  sag.replaceChildren();
  if (token && ben) {
    sag.append(
      el("a", { href: "#/profil", class: "profil-link" }, avatarCiz(ben.gorunenAd, ben.avatarVar, 36, ben.kullaniciAdi), ben.gorunenAd),
      el("button", { class: "ikincil kucuk", onclick: oturumuKapat }, "Çıkış")
    );
  } else {
    sag.append(
      el("button", { class: "ikincil kucuk", onclick: () => (location.hash = "#/giris") }, "Giriş yap"),
      el("button", { class: "kucuk vurgulu", onclick: () => (location.hash = "#/giris/kayit") }, "Kayıt ol")
    );
  }
}

// ---------- Sayfa: giriş / kayıt / şifremi unuttum ----------

async function girisSayfasi(mod = "giris", mesaj = "") {
  if (token) { location.hash = "#/"; return; }
  sayfa.replaceChildren();

  const sekme = (yazi, hedef) =>
    el("button", { class: mod === hedef ? "aktif" : "", onclick: () => girisSayfasi(hedef) }, yazi);
  const hata = el("p", { class: "hata" });
  const kart = el("section", { class: "kart dar" });
  if (mod !== "unuttum") kart.append(el("div", { class: "sekmeler" }, sekme("Giriş yap", "giris"), sekme("Kayıt ol", "kayit")));
  if (mesaj) kart.append(el("p", { class: "hata basari" }, mesaj));

  if (mod === "giris") {
    const ad = el("input", { placeholder: "Kullanıcı adı", autocomplete: "username" });
    const parola = el("input", { type: "password", placeholder: "Parola", autocomplete: "current-password" });
    kart.append(el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const v = await api("/api/giris", "POST", { kullaniciAdi: ad.value, parola: parola.value });
          token = v.token;
          localStorage.setItem("token", token);
          await benYukle();
          menuCiz();
          location.hash = "#/";
        } catch (err) { hata.textContent = err.message; }
      },
    }, ad, parola, el("button", {}, "Giriş yap"),
      el("button", { type: "button", class: "ikincil", style: "margin-left:8px", onclick: () => girisSayfasi("unuttum") }, "Şifremi unuttum"), hata));
  }

  if (mod === "kayit") {
    const sorular = await api("/api/sorular");
    const ad = el("input", { placeholder: "Kullanıcı adı (3-20 karakter)", autocomplete: "username" });
    const parola = el("input", { type: "password", placeholder: "Parola (en az 6 karakter)", autocomplete: "new-password" });
    const soru = el("select", {}, ...sorular.map((s, i) => el("option", { value: i }, s)));
    const cevap = el("input", { placeholder: "Güvenlik sorusunun cevabı" });
    kart.append(el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const v = await api("/api/kayit", "POST", {
            kullaniciAdi: ad.value, parola: parola.value, soruNo: soru.value, cevap: cevap.value,
          });
          girisSayfasi("giris", v.mesaj);
        } catch (err) { hata.textContent = err.message; }
      },
    }, ad, parola, el("label", { class: "etiket" }, "Güvenlik sorusu (şifreni unutursan gerekecek)"), soru, cevap,
      el("button", {}, "Kayıt ol"), hata));
  }

  if (mod === "unuttum") {
    const ad = el("input", { placeholder: "Kullanıcı adın" });
    const alan = el("div");
    kart.append(el("h2", { style: "margin-bottom:12px" }, "Şifremi unuttum"), el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const { soru } = await api("/api/guvenlik-sorusu/" + encodeURIComponent(ad.value.trim()));
          hata.textContent = "";
          const cevap = el("input", { placeholder: "Cevabın" });
          const yeni = el("input", { type: "password", placeholder: "Yeni parola (en az 6 karakter)", autocomplete: "new-password" });
          alan.replaceChildren(el("form", {
            onsubmit: async (e2) => {
              e2.preventDefault();
              try {
                const v = await api("/api/sifre-sifirla", "POST", { kullaniciAdi: ad.value.trim(), cevap: cevap.value, yeniParola: yeni.value });
                girisSayfasi("giris", v.mesaj);
              } catch (err) { hata.textContent = err.message; }
            },
          }, el("p", {}, "Güvenlik sorun: ", el("b", {}, soru)), cevap, yeni, el("button", {}, "Parolayı değiştir")));
        } catch (err) { hata.textContent = err.message; }
      },
    }, ad, el("button", {}, "Devam"),
      el("button", { type: "button", class: "ikincil", style: "margin-left:8px", onclick: () => girisSayfasi("giris") }, "Geri")), alan, hata);
  }

  sayfa.append(kart);
}

// ---------- Sayfa: akış ----------

// Akıştaki kısa kart: kapak, başlık, özet, yazar. Tıklayınca yazının tamamı açılır.
function akisKarti(y) {
  return el("a", { class: "kart yazi yazi-kart", href: "#/yazi/" + y._id },
    y.kapakVar && el("div", { class: "kapak-kutu" }, el("img", { class: "kapak", alt: "", loading: "lazy", src: `/api/yazilar/${y._id}/kapak` })),
    el("div", { class: "yazi-ic" },
      el("h3", {}, y.baslik),
      el("p", { class: "ozet" }, y.ozet),
      el("div", { class: "yazar" },
        avatarCiz(y.yazarAd, y.yazarAvatarVar, 28, y.yazar),
        el("span", { class: "yazar-ad" }, y.yazarAd),
        el("span", { class: "nokta" }, "·"), tarihYaz(y.tarih)),
      el("div", { class: "alt-satir" },
        el("span", { class: "bilgi" }, `${y.okumaDk} dk okuma · 👍 ${y.begeni} · 👎 ${y.dislike}`),
        el("span", { class: "devam" }, "Devamını oku →"))));
}

async function akisSayfasi() {
  const liste = await api("/api/yazilar");
  sayfa.append(el("div", { class: "satir ara" },
    el("h2", { class: "baslik-cizgi" }, "Yazılar"),
    token && el("button", { onclick: () => (location.hash = "#/yaz") }, "Yeni yazı")));
  if (liste.length === 0) sayfa.append(el("p", { class: "bilgi" }, "Henüz yazı yok."));
  liste.forEach((y) => sayfa.append(akisKarti(y)));
}

// ---------- Sayfa: tek yazı (tamamı) ----------

// Beğen / beğenme: aynı butona tekrar basınca oy geri alınır
function oylarCiz(y) {
  const dugme = (tur, simge, sayi) =>
    el("button", {
      class: "oy" + (y.benimOyum === tur ? " secili-" + tur : ""),
      onclick: async () => {
        if (!token) { location.hash = "#/giris"; return; }
        try {
          const yeni = await api(`/api/yazilar/${y._id}/oy`, "POST", { oy: y.benimOyum === tur ? null : tur });
          kutu.replaceWith(oylarCiz(yeni));
        } catch (err) { alert(err.message); }
      },
    }, `${simge} ${sayi}`);
  const kutu = el("div", { class: "oylar" }, dugme("begeni", "👍", y.begeni), dugme("dislike", "👎", y.dislike));
  return kutu;
}

async function yaziSayfasi(id) {
  const y = await api("/api/yazilar/" + id);
  sayfa.append(el("article", { class: "kart yazi tam-yazi" },
    y.kapakVar && el("img", { class: "kapak", alt: "", src: `/api/yazilar/${y._id}/kapak` }),
    el("div", { class: "yazi-ic" },
      el("a", { href: "#/", class: "geri" }, "← Tüm yazılar"),
      el("h1", { class: "yazi-baslik" }, y.baslik),
      el("div", { class: "yazar" },
        avatarCiz(y.yazarAd, y.yazarAvatarVar, 36, y.yazar),
        el("div", {}, el("div", { class: "yazar-ad" }, y.yazarAd),
          el("div", { class: "bilgi" }, `${tarihYaz(y.tarih)} · ${y.okumaDk} dk okuma`))),
      icerikCiz(y.icerik),
      el("div", { class: "satir ara", style: "margin:18px 0 0" },
        oylarCiz(y),
        ben && ben.kullaniciAdi === y.yazar && el("button", { class: "ikincil kucuk", onclick: () => (location.hash = "#/yaz/" + y._id) }, "Düzenle")))));
}

// ---------- Sayfa: tek yazı (tüm içerik) ----------

async function yaziDetaySayfasi(id) {
  const y = await api("/api/yazilar/" + id);
  sayfa.append(el("a", { href: "#/", class: "geri" }, "← Tüm yazılar"), yaziKarti(y, true));
}

// ---------- Sayfa: profil ve yazılarım ----------

// Hesap ayarları: şifre ve güvenlik sorusu değiştirme (ikisi de mevcut parolayı ister).
function hesapAyarlari() {
  const alan = el("div", { class: "ayar-alan" });
  const mesaj = el("p", { class: "hata" });

  // Ortak form: başlık + alanlar + kaydet/vazgeç. Başarılı olunca formu kapatıp mesaj gösterir.
  function formAc(baslik, elemanlar, yol, govde) {
    const hata = el("p", { class: "hata" });
    mesaj.textContent = "";
    alan.replaceChildren(el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const v = await api(yol, "PUT", govde());
          alan.replaceChildren();
          mesaj.className = "hata basari";
          mesaj.textContent = v.mesaj;
        } catch (err) { hata.textContent = err.message; }
      },
    }, el("h3", {}, baslik), ...elemanlar,
      el("div", { class: "satir" },
        el("button", { class: "kucuk" }, "Kaydet"),
        el("button", { type: "button", class: "ikincil kucuk", onclick: () => alan.replaceChildren() }, "Vazgeç")),
      hata));
  }

  function parolaDegistir() {
    const eski = el("input", { type: "password", placeholder: "Mevcut parola", autocomplete: "current-password" });
    const yeni = el("input", { type: "password", placeholder: "Yeni parola (en az 6 karakter)", autocomplete: "new-password" });
    formAc("Şifreyi değiştir", [eski, yeni], "/api/ben/parola", () => ({ eskiParola: eski.value, yeniParola: yeni.value }));
  }

  async function soruDegistir() {
    const sorular = await api("/api/sorular");
    const parola = el("input", { type: "password", placeholder: "Mevcut parola", autocomplete: "current-password" });
    const soru = el("select", {}, ...sorular.map((s, i) => el("option", { value: i }, s)));
    const cevap = el("input", { placeholder: "Yeni cevap" });
    formAc("Güvenlik sorusunu değiştir", [parola, soru, cevap], "/api/ben/guvenlik",
      () => ({ parola: parola.value, soruNo: soru.value, cevap: cevap.value }));
  }

  return el("section", { class: "kart" },
    el("h3", { style: "margin-bottom:12px" }, "Hesap ayarları"),
    el("div", { class: "satir" },
      el("button", { class: "ikincil kucuk", onclick: parolaDegistir }, "Şifreyi değiştir"),
      el("button", { class: "ikincil kucuk", onclick: soruDegistir }, "Güvenlik sorusunu değiştir")),
    alan, mesaj);
}

async function profilSayfasi() {
  const dosya = el("input", { type: "file", accept: "image/*", style: "display:none" });
  const hata = el("p", { class: "hata" });

  dosya.onchange = async () => {
    if (!dosya.files[0]) return;
    try {
      const avatar = await resimKucult(dosya.files[0], 256, 256);
      await api("/api/ben/avatar", "PUT", { avatar });
      await profilGuncellendi(true);
    } catch (err) { hata.textContent = err.message; }
  };
  async function profilGuncellendi(var_) {
    ben.avatarVar = var_;
    avatarSurum = Date.now();
    menuCiz();
    yonlendir();
  }

  // Tam ad: boşluklu yazılabilir (ör. Muhammed Can Harmanşah). Giriş yine kullanıcı adıyla yapılır.
  // Normalde ad yazı olarak görünür; "Adı düzenle"ye basınca kutuya dönüşür.
  const adAlani = el("div", { class: "ad-alani" });
  function adiGoster() {
    adAlani.replaceChildren(
      el("h2", {}, ben.gorunenAd),
      el("button", { class: "ikincil kucuk", onclick: adiDuzenle }, "Adı düzenle"));
  }
  function adiDuzenle() {
    const kutu = el("input", { value: ben.gorunenAd, maxlength: "40", placeholder: "Ad Soyad" });
    adAlani.replaceChildren(el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const v = await api("/api/ben", "PUT", { gorunenAd: kutu.value });
          ben.gorunenAd = v.gorunenAd;
          menuCiz();
          yonlendir();
        } catch (err) { hata.textContent = err.message; }
      },
    }, kutu,
      el("button", { class: "kucuk" }, "Kaydet"),
      el("button", { type: "button", class: "ikincil kucuk", onclick: adiGoster }, "Vazgeç")));
    kutu.focus();
  }
  adiGoster();

  sayfa.append(el("section", { class: "kart" },
    el("div", { class: "profil-ust" },
      avatarCiz(ben.gorunenAd, ben.avatarVar, 110, ben.kullaniciAdi),
      adAlani,
      el("div", { class: "bilgi" }, "@" + ben.kullaniciAdi),
      el("div", { class: "satir", style: "justify-content:center" },
        dosya,
        el("button", { class: "ikincil kucuk", onclick: () => dosya.click() }, "Profil resmini değiştir"),
        ben.avatarVar && el("button", {
          class: "ikincil kucuk",
          onclick: async () => { await api("/api/ben/avatar", "PUT", { avatar: null }); profilGuncellendi(false); },
        }, "Kaldır")),
      hata)));

  sayfa.append(hesapAyarlari());

  // Yazılarım: düzenleme ve silme akışta değil, burada yapılır
  const yazilarim = await api("/api/yazilarim");
  sayfa.append(el("div", { class: "satir ara" },
    el("h2", {}, "Yazılarım"),
    el("button", { onclick: () => (location.hash = "#/yaz") }, "Yeni yazı")));
  if (yazilarim.length === 0) sayfa.append(el("p", { class: "bilgi" }, "Henüz yazın yok."));

  yazilarim.forEach((y) => {
    sayfa.append(el("article", { class: "kart yazilarim-satir" },
      y.kapakVar && el("img", { class: "kucuk-kapak", alt: "", src: `/api/yazilar/${y._id}/kapak` }),
      el("div", { class: "bilgi-kutu" },
        el("h3", {}, el("a", { href: "#/yazi/" + y._id, class: "baslik-link" }, y.baslik)),
        el("div", { class: "bilgi" }, `${tarihYaz(y.tarih)} · 👍 ${y.begeni} · 👎 ${y.dislike}`)),
      el("div", { class: "satir" },
        el("button", { class: "ikincil kucuk", onclick: () => (location.hash = "#/yaz/" + y._id) }, "Düzenle"),
        el("button", {
          class: "tehlike kucuk",
          onclick: async () => {
            if (!confirm("Bu yazı silinsin mi?")) return;
            try { await api("/api/yazilar/" + y._id, "DELETE"); yonlendir(); } catch (err) { alert(err.message); }
          },
        }, "Sil"))));
  });
}

// ---------- Sayfa: yazı ekle / düzenle ----------

async function yazSayfasi(id) {
  let yazi = null;
  if (id) {
    yazi = await api("/api/yazilar/" + id);
    if (yazi.yazar !== ben.kullaniciAdi) throw new Error("Bu yazı sana ait değil.");
  }

  // kapak: undefined = değişmedi, null = kaldırıldı, metin = yeni resim (data URL)
  let kapak;
  const baslik = el("input", { placeholder: "Başlık", value: yazi ? yazi.baslik : "" });
  const icerik = el("textarea", { class: "buyuk", placeholder: "Yazını buraya yaz...\n\nhttp:// ile başlayan adresler link olur.\nKod için ``` ile başlayıp ``` ile bitir, satır içi kod için `böyle` yaz." });

  // İmlecin olduğu yere ```dil ... ``` iskeletini ekler
  function kodBlogunuEkle() {
    const bas = icerik.selectionStart, son = icerik.selectionEnd;
    const secili = icerik.value.slice(bas, son);
    const ekle = "\n```js\n" + secili + "\n```\n";
    icerik.value = icerik.value.slice(0, bas) + ekle + icerik.value.slice(son);
    icerik.focus();
    icerik.selectionStart = icerik.selectionEnd = bas + 7 + secili.length; // imleç kodun sonunda
  }
  icerik.value = yazi ? yazi.icerik : "";
  const onizleme = el("img", { class: "kapak-onizleme", alt: "" });
  const dosya = el("input", { type: "file", accept: "image/*", style: "display:none" });
  const hata = el("p", { class: "hata" });

  function onizlemeyiGuncelle() {
    const mevcut = yazi && yazi.kapakVar && kapak === undefined ? `/api/yazilar/${yazi._id}/kapak?v=${Date.now()}` : "";
    const adres = kapak || mevcut;
    onizleme.style.display = adres ? "block" : "none";
    if (adres) onizleme.src = adres;
  }
  dosya.onchange = async () => {
    if (!dosya.files[0]) return;
    try { kapak = await resimKucult(dosya.files[0], 1200, 400); onizlemeyiGuncelle(); }
    catch (err) { hata.textContent = err.message; }
  };
  onizlemeyiGuncelle();

  sayfa.append(el("section", { class: "kart" },
    el("h2", { style: "margin-bottom:14px" }, yazi ? "Yazıyı düzenle" : "Yeni yazı"),
    baslik,
    el("label", { class: "etiket" }, "Kapak resmi (yatay, isteğe bağlı)"),
    onizleme,
    el("div", { class: "satir", style: "margin-bottom:12px" },
      dosya,
      el("button", { class: "ikincil kucuk", onclick: () => dosya.click() }, "Resim seç"),
      el("button", { class: "ikincil kucuk", onclick: () => { kapak = null; onizlemeyiGuncelle(); } }, "Resmi kaldır")),
    el("div", { class: "satir", style: "margin-bottom:8px" },
      el("button", { class: "ikincil kucuk", type: "button", onclick: kodBlogunuEkle }, "{ } Kod bloğu ekle"),
      el("span", { class: "bilgi" }, "Dil adını (js, python, html...) ``` işaretinden sonra değiştirebilirsin")),
    icerik,
    el("div", { class: "satir", style: "margin-top:10px" },
      el("button", {
        onclick: async () => {
          const govde = { baslik: baslik.value, icerik: icerik.value };
          if (kapak !== undefined) govde.kapak = kapak;
          try {
            if (yazi) await api("/api/yazilar/" + yazi._id, "PUT", govde);
            else await api("/api/yazilar", "POST", govde);
            location.hash = yazi ? "#/profil" : "#/";
          } catch (err) { hata.textContent = err.message; }
        },
      }, yazi ? "Güncelle" : "Yayınla"),
      el("button", { class: "ikincil", onclick: () => history.back() }, "Vazgeç")),
    hata));
}

// ---------- Manşetteki kısa bilgiler ----------

async function bilgileriYukle() {
  try {
    const s = await api("/api/istatistik");
    const oge = (sayi, etiket) => el("div", { class: "bilgi-oge" }, el("b", {}, String(sayi)), el("span", {}, etiket));
    document.getElementById("mansetBilgi").replaceChildren(oge(s.yazi, "yazı"), oge(s.yazar, "yazar"), oge(s.begeni, "beğeni"));
  } catch { document.getElementById("mansetBilgi").replaceChildren(); } // alınamazsa bu alan gizli kalır
}

// ---------- Yönlendirme ----------

async function yonlendir() {
  const [, sayfaAdi, id] = (location.hash.replace(/^#/, "") || "/").split("/");
  sayfa.replaceChildren();
  bilgileriYukle(); // sayılar her sayfa değişiminde tazelenir

  // Giriş gerektiren sayfalar
  if ((sayfaAdi === "profil" || sayfaAdi === "yaz") && !ben) { location.hash = "#/giris"; return; }

  try {
    if (sayfaAdi === "giris") await girisSayfasi(id === "kayit" ? "kayit" : "giris");
    else if (sayfaAdi === "profil") await profilSayfasi();
    else if (sayfaAdi === "yaz") await yazSayfasi(id);
    else if (sayfaAdi === "yazi") await yaziSayfasi(id);
    else await akisSayfasi();
  } catch (err) {
    sayfa.append(el("p", { class: "hata" }, err.message));
  }
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", yonlendir);

(async function basla() {
  try { await benYukle(); } catch { token = null; ben = null; localStorage.removeItem("token"); }
  menuCiz();
  yonlendir();
})();
