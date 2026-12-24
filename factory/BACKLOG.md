# İş listesi

En değerli iş üstte. Biten iş silinir, ne yapıldığı `LOG.md` içine yazılır.

## Sıradaki

1. **Tarihi belli fiyat değişiklikleri.** Her birini satıcının sayfasında doğrula, sonra kaydı güncelle:
   - 1 Ocak 2027: Gemini 3.8 Flash iki katına çıkıyor. Yeni fiyatı ana fiyat yap, `scheduled_price` alanını kaldır, yayınla.
   - 12 Ocak 2027: Gemini 4 modellerinde önbelleğe yazma 1,25 kat. Sayfalar bunu tarihiyle söylüyor. O gün doğrula, `scheduled_cache_write` değerini `cache_write_*` alanlarına taşı.
   - 1 Şubat 2027'ye kadar: MongoDB Atlas artışı bitiyor; kayıtta yeni fiyatlar var, artış cümlesini kaldır.
2. **Hetzner CX serisi.** 24 Aralık'ta satışta değildi, bu yüzden CPX fiyatlanıyor. Her vardiyada bak; geri gelirse
   CX23 ve CX33'ü geri ekle.
3. **Render Postgres ve PlanetScale ekle.** Render'ın veritabanı ayda 6 dolardan (256 MB) başlıyor, depolama GB başına 0,30 dolar.
   Fiyat sayfaları okunabiliyor.
4. **Auth0 30.000 kullanıcı üstü.** Fiyat sayfası bu sınırın üstünde tutar göstermiyor, hesap "uyan plan yok" diyor. Sayfa değişirse ekle.
5. **Mistral 5 Flash ve Nano.** Fiyatları yayınlandı ama ikisi de önizlemede. Önizleme bitince ekle.
6. Supabase Pro'da ek proje başına işlem ücreti (ayda 10 dolardan) metinde var, hesapta yok.
7. **Scaleway kredi programı.** Sayfası otomatik okumayı reddediyor (403), kayıt 20 Aralık'tan kalma. Arama sonuçları
   Founders için 1.000 avro, Early için 9.000 avro ve Growth için 36.000 avroya kadar gösteriyor. Sayfa bir tarayıcıda okunmadan kayıt değişmez.

## Sonra

- Vercel, Netlify ve Cloudflare için fonksiyon işlem gücü: Railway ve Fly.io'da sayılıyor, bunlarda sayılmıyor (sayfalarda yazıyor).
- Coolify ile kendi sunucusunda barındırma seçeneği.
- WorkOS ve Auth0 için kurumsal müşteri (SSO bağlantısı) sayısı: WorkOS bağlantı başına 125 dolar alıyor, hesapta yok.
- Dataset için CSV indirme.
- DeepSeek için yoğun olmayan saat payı: şu an bütün gün yoğun saat fiyatı kullanılıyor.
- Sayfaya özel paylaşım görseli (derleme sırasında, ücretsiz).
