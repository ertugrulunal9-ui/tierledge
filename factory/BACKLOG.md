# İş listesi

En değerli iş üstte. Biten iş silinir, ne yapıldığı `LOG.md` içine yazılır.

## Sıradaki

1. **Tarihi belli fiyat değişiklikleri.** Her birini satıcının sayfasında doğrula, sonra kaydı güncelle:
   - 1 Ocak 2027: Gemini 3.8 Flash iki katına çıkıyor. Yeni fiyatı ana fiyat yap, `scheduled_price` alanını kaldır, yayınla.
   - 12 Ocak 2027: Gemini 4 modellerinde önbelleğe yazma 1,25 kat. Sayfalar bunu tarihiyle söylüyor. O gün doğrula, `scheduled_cache_write` değerini `cache_write_*` alanlarına taşı.
   - 1 Şubat 2027'ye kadar: MongoDB Atlas artışı bitiyor; kayıtta yeni fiyatlar var, artış cümlesini kaldır.
2. **Hetzner CX serisi.** 24 Aralık'ta satışta değildi, bu yüzden CPX fiyatlanıyor. Her vardiyada bak; geri gelirse
   CX23 ve CX33'ü geri ekle.
3. **Render ekle.** Rakip sayfaların çoğunda var, bizde yok. Ardından `render-vs-railway` ve `render-vs-flyio`.
4. **Auth0, WorkOS AuthKit ve Firebase ekle.** "Clerk alternatives" sayfasını güçlendirir.
5. **Veritabanı boyutu.** Bütün veritabanları en küçük sürekli açık sunucuyla fiyatlanıyor. Kullanıcıya bellek
   seçtir (1, 4, 8, 16 GB); Supabase, Neon ve Atlas'ın boyut fiyatları yayınlanmış durumda.
6. **Batch fiyatları.** Rakip LLM tablolarında var. Şema, motor ve TypeScript tarafı birlikte değişir.
7. **Mistral 5 Flash ve Nano.** Fiyatları yayınlandı ama ikisi de önizlemede. Önizleme bitince ekle.
8. **Railway modeli.** Dahil olan kredi hem trafiğe hem işlem gücüne tam sayılıyor; ikisi birlikte yüksekse fatura düşük çıkıyor.
9. Supabase Pro'da ek proje başına işlem ücreti (ayda 10 dolardan) metinde var, hesapta yok.
10. Anthropic Startup Program: VC yatırımı gerçekten şart mı?

## Sonra

- PlanetScale; Coolify ile kendi sunucusunda barındırma seçeneği.
- "Trafik faturası" sayfası: aynı GB her barındırıcıda kaça gelir.
- Dataset için CSV indirme.
- DeepSeek için yoğun olmayan saat payı: şu an bütün gün yoğun saat fiyatı kullanılıyor.
- Sayfaya özel paylaşım görseli (derleme sırasında, ücretsiz).
