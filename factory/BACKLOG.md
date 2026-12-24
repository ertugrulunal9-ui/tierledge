# İş listesi

En değerli iş üstte. Biten iş silinir, ne yapıldığı `LOG.md` içine yazılır.

## Sıradaki

1. **Tarihi belli fiyat değişiklikleri.** Her birini satıcının sayfasında doğrula, sonra kaydı güncelle:
   - 1 Ocak 2027: Gemini 3.8 Flash iki katına çıkıyor. Yeni fiyatı ana fiyat yap, `scheduled_price` alanını kaldır,
     Gemini 3.8 Flash ve Gemini Helium notlarındaki "From Jan 1" cümlesini geçmişe çevir, yayınla.
   - 12 Ocak 2027: Gemini 4 modellerinde önbelleğe yazma 1,25 kat. Sayfalar bunu tarihiyle söylüyor. O gün doğrula, `scheduled_cache_write` değerini `cache_write_*` alanlarına taşı.
   - 1 Şubat 2027'ye kadar: MongoDB Atlas artışı bitiyor; kayıtta yeni fiyatlar var, artış cümlesini kaldır.
2. **Hetzner CX serisi.** 24 Aralık'ta satışta değildi, bu yüzden CPX fiyatlanıyor. Her vardiyada bak; geri gelirse
   CX23 ve CX33'ü geri ekle.
3. **Render Postgres ekle.** Ayda 6 dolardan (256 MB) başlıyor, depolama GB başına 0,30 dolar. Çalışma alanı ücretini Render
   barındırmayla paylaşıyor: ikisi birlikte seçilince 25 dolar iki kez sayılmamalı.
4. **Auth0 50.000 kullanıcı üstü.** Auth0 bu sınırın üstünde fiyat yayınlamıyor (30.000 üstü yalnızca auth0.com/pricing.md içinde),
   hesap "uyan plan yok" diyor. Sayfa değişirse ekle. Firebase'in ücretli Identity Platform eki (MFA, SAML) de hesapta seçilemiyor.
5. **Mistral 5 Flash ve Nano.** Fiyatları yayınlandı ama ikisi de önizlemede. Önizleme bitince ekle.
6. Supabase Pro'da ek proje başına işlem ücreti (ayda 10 dolardan) metinde var, hesapta yok.
7. **Scaleway kredi programı.** Sayfası otomatik okumayı reddediyor (403), kayıt 20 Aralık'tan kalma. Arama sonuçları
   Founders için 1.000 avro, Early için 9.000 avro ve Growth için 36.000 avroya kadar gösteriyor. Sayfa bir tarayıcıda okunmadan kayıt değişmez.

## Sonra

- Kullanıcı başına istek sayısı (şimdi 100) hesaplayıcıda ayarlanabilir olsun: Vercel, Netlify ve Cloudflare fiyatını doğrudan etkiliyor.
- Vercel Fast Origin Transfer (GB başına 0,06 dolar) ve Netlify deploy kredisi hesapta yok.
- Coolify ile kendi sunucusunda barındırma seçeneği.
- WorkOS ve Auth0 için kurumsal müşteri (SSO bağlantısı) sayısı: WorkOS bağlantı başına 125 dolar alıyor, hesapta yok.
- Dataset için CSV indirme.
- DeepSeek için yoğun olmayan saat payı: şu an bütün gün yoğun saat fiyatı kullanılıyor.
- Sayfaya özel paylaşım görseli (derleme sırasında, ücretsiz).
