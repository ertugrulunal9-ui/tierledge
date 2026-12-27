# İş listesi

En değerli iş üstte. Biten iş silinir, ne yapıldığı `LOG.md` içine yazılır.

## Sıradaki

0. **27 Aralık sürümü yayınlanırken** `data/updates.json` içindeki 27 Aralık tarihli Anthropic kaydına yayın gününü yaz ve paketi yeniden çıkar.
1. **Tarihi belli fiyat değişiklikleri.** Her birini satıcının sayfasında doğrula, sonra kaydı güncelle ve
   `data/updates.json` içine `vendor_change` olarak yaz:
   - 1 Ocak 2027: Gemini 3.8 Flash iki katına çıkıyor. Yeni fiyatı ana fiyat yap, `scheduled_price` alanını kaldır,
     `data/older_models.json` içindeki Gemini 3.6 Flash için de aynısını yap. Gemini 3.8 Flash ve Gemini Helium notlarındaki "From Jan 1" cümlesini geçmişe çevir, yayınla.
     Aynı gün Clerk dizin eşitlemesini (SCIM) ücretlendirmeye başlıyor: Clerk SSO notundaki ve `/sso-pricing/` sayfasındaki "from January 1, 2027" ifadesini şimdiki zamana çevir.
   - 12 Ocak 2027: Gemini 4 modellerinde önbelleğe yazma 1,25 kat. Sayfalar bunu tarihiyle söylüyor. O gün doğrula, `scheduled_cache_write` değerini `cache_write_*` alanlarına taşı
     (Gemini Hydrogen dahil). Google, Helium'u Gemini 4 modelleri arasında sayıyor ama duyuruda adını vermiyor: ücret alınıyorsa ekle, notunu düzelt.
   - 15 Mart 2027: Cloudflare R2'nin eski abonelikleri de GB başına 0,0185 dolara geçiyor. `cloudflare-r2` notundaki "Older ones pay" cümlesini ve `web/src/lib/shareCards.ts` içindeki `r2Price` notunu kaldır.
   - 31 Mart 2027: Lemon Squeezy kapanıyor. O günden sonra `/payment-fees/` metinlerini geçmiş zamana çevir. 1 Aralık 2027'de Stripe'ın geçiş indirimi bitiyor.
   - 1 Şubat 2027'ye kadar: MongoDB Atlas artışı bitiyor; kayıtta yeni fiyatlar var, artış cümlesini kaldır.
2. **Hetzner CX serisi.** 24 Aralık'ta satışta değildi, bu yüzden CPX fiyatlanıyor. Her vardiyada bak; geri gelirse
   CX23 ve CX33'ü geri ekle.
3. **Auth0 50.000 kullanıcı üstü.** Auth0 bu sınırın üstünde fiyat yayınlamıyor (30.000 üstü yalnızca auth0.com/pricing.md içinde),
   hesap "uyan plan yok" diyor. Sayfa değişirse ekle. Firebase'in ücretli Identity Platform eki (MFA, SAML) de hesapta seçilemiyor.
4. **Mistral 5 Flash ve Nano.** Fiyatları yayınlandı ama ikisi de önizlemede. Önizleme bitince ekle.
5. Supabase Pro'da ek proje başına işlem ücreti (ayda 10 dolardan) metinde var, hesapta yok.
6. **Scaleway kredi programı.** Sayfası otomatik okumayı reddediyor (403), kayıt 20 Aralık'tan kalma. Arama sonuçları
   Founders için 1.000 avro, Early için 9.000 avro ve Growth için 36.000 avroya kadar gösteriyor. Sayfa bir tarayıcıda okunmadan kayıt değişmez.
   Kayıt denetlenince `/about/` ve `/corrections/` sayfalarındaki "could not recheck" cümlesi kendiliğinden kalkar.

## Sonra

- Vercel Fast Origin Transfer (GB başına 0,06 dolar) ve Netlify deploy kredisi hesapta yok.
- Netlify'da artan paket kredisinin sonraki aya devredip devretmediği bilinmiyor (docs.netlify.com bu ortamdan açılmıyor); hesap devretmediğini varsayıyor.
- 7 Ocak 2027'de Netlify Server genel kullanıma açılıyor (GB-saat başına 3 kredi). O gün sayfasında doğrula, gerekiyorsa kaydı güncelle.
- Coolify ile kendi sunucusunda barındırma seçeneği.
- Wasabi yeni hesaplara herkese açık dosya paylaşımını kapalı tutuyor olabilir: kendi belgesinden (`docs.wasabi.com`, bu ortamdan açılmıyor) doğrula, doğruysa kaydın notuna yaz.
- Depolama sayfasında soğuk saklama sınıfları, ABD dışı bölgeler ve Azure Blob Storage yok. Hetzner'in dolar fiyatı sayfasının kullandığı
  `website-price-api.hetzner.com/api/v1/products/CLOUD_84` (85: ek depolama, 86: ek trafik) adresinde; sayfanın düz metni yalnızca avro gösteriyor.
- Harcama sınırları: Cloudflare sınırı başka ürünlere de getireceğini yazıyor (R2 gelirse kayıt değişir). AWS'nin eski hesaplara sınır verip vermediği,
  duraklatılan projede S3 dosyalarının faturalanıp faturalanmadığı ve OpenAI otomatik yüklemesinin varsayılanı belgelerinde bulunamadı (`docs.aws.amazon.com` ve `help.openai.com` bu ortamdan açılmıyor).
- Supabase kayıt (log) ücretini duyurdu, 2027 başında faturalamaya başlayacak: Pro ve Team'de 20 GB üstü GB başına 0,50 dolar. Tarih belli olunca kaydı güncelle.
- SSO müşteri sayısı ana hesaplayıcıda da seçilebilsin; şimdilik yalnızca `/sso-pricing/` sayfasında. O sayfaya AWS Cognito gibi yeni kimlik servisleri eklenebilir.
- DeepSeek için yoğun olmayan saat payı: şu an bütün gün yoğun saat fiyatı kullanılıyor.
- Kodlama aboneliği mi API mi (Copilot, Claude Code, Codex): API tarafı hesaplanabiliyor ama satıcılar abonelik kotasını token olarak yazmıyor, kesin başa baş noktası verilemez.
- Hata izleme ve kayıt saklama (Sentry, Better Stack, Axiom, Grafana Cloud, PostHog, Datadog): talep var, birimleri farklı olduğu için iş büyük.
- Heroku Postgres Advanced'ın ek depolaması faturalama belgesinde GB başına 0,30 dolar, eklenti sayfasında 0,20 dolar. Kayıt 0,30 kullanıyor; satıcı düzeltince güncelle.
  Heroku Performance dyno'ları taşınma hesaplayıcısında yok: kendi işlemcileri var, bellekle karşılaştırılamaz.
- `/payment-fees/`: Creem kayıtlı kart taşımayı geliştiriyor, Dodo'nun fiyat sayfası ile soru sayfası PayPal konusunda çelişiyor. Kayıtlar kontrol edilirken ikisine de bak.
  ABD dışındaki satıcının ödeme alma kesintisi (Paddle 15 dolar, Lemon Squeezy %1, Polar en çok %1,25) metinde var, hesapta seçilemiyor.
- Redis (Upstash, Redis Cloud, sabit boy sunucular): talep kanıtı zayıf, çoğu tartışma 2023'ten eski.
- Astro 5'ten güncel sürüme geçiş. Bilinen açıklar sunucu ve geliştirme tarafında, sitemiz yalnızca hazır dosya yayınlıyor; yine de geride kalmayalım.
