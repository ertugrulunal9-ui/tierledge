# Vardiya kaydı

En yeni vardiya üstte. Yalnızca ürün işi yazılır; trafik ve kullanıcı rakamları sohbetteki raporda kalır.

## 1. Vardiya: 24 Aralık 2026

**Teşhis:** Hesap motoru sağlamdı ama insanların aradığı sayfalar yoktu, telefonda her sayfa yana taşıyordu.

**Üretilen (yayın onayı bekliyor):**
- LLM fiyat hesaplayıcısı ve 15 model sayfası.
- Ücretsiz planlar karşılaştırması.
- 10 "alternatifler" sayfası, 12 yeni karşılaştırma ve kullanıcı sayısına göre hangisinin ucuz olduğu tablosu.
- Simülatörde her seçeneğin fiyatı, telefonda sabit fatura çubuğu.
- Mobil taşma, bitişik üst boşluk, elle yazılmış tarih ve kaymış panel düzeltmeleri.
- Supabase Auth artık gerektirdiği Supabase planıyla fiyatlanıyor; Clerk'te 100 bin üstü indirimli oran eklendi.
- Vercel kaydı satıcının kendi sayfalarıyla baştan doğrulandı; ayda 20 dolarlık 50 TB trafik kademesi eklendi.
- Yayın kapısı (`scripts/check-site.mjs`) ve sürümden sonra IndexNow bildirimi.

**Denetimden çıkan ders:** Bir hizmet başka bir planın içinde satılıyorsa fiyatı tek başına gösterilmez
(`bundled_with_id`). Tarihi belli fiyat değişikliği olan sayfada fiyat her zaman tarihiyle yazılır.
