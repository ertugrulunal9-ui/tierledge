# İş listesi

En değerli iş üstte. Biten iş silinir, ne yapıldığı `LOG.md` içine yazılır.

## Sıradaki

0. **Sonraki sürümden önce.** `cdf2905` ile `46b9e57` arası 1 Ocak'ta incelendi ve düzeltildi; `release-reviewer` yalnız sonrasına baksın. `data/updates.json` içindeki `aws-activate-founders`, `aws-activate-portfolio` (ücretli plan),
   `google-cloud-start`, `google-cloud-scale`, `sandboxes:aws-lambda-microvms` ve `sandboxes:aws-agentcore` düzeltmelerinin tarihini yayın gününe çevir. Astro 7 Node 22.23.4 ya da yenisini istiyor: Netlify önizlemesi kurulmadan birleştirme.
1. **Tarihi belli fiyat değişiklikleri.** Her birini satıcının sayfasında doğrula, sonra kaydı güncelle ve
   `data/updates.json` içine `vendor_change` olarak yaz:
   - 6 Ocak 2027: tts-1, tts-1-hd ve gpt-4o-mini-tts kapanıyor. `/text-to-speech-pricing/` hesaplayıcısı onları o gün bırakıyor. Metinler tarihten sonra da doğru okunuyor; sonraki yayında cevap kutusunu, soruları, açıklamayı ve paylaşım kartını geçmiş zamana çevir.
   - 28 Ocak 2027: Google Cloud'un Long Audio Synthesis yolu kapanıyor. `/text-to-speech-pricing/` içindeki cümleyi kaldır. 30 Ocak'ta eski Gemini TTS önizlemeleri kapanıyor.
   - Metinden sese, buradan okunamayanlar: Deepgram Aura-1'in dilleri, Polly ve Deepgram'ın istek sınırları, Polly Standard'ın ücretsiz hakkının süresi (Amazon'un sayfaları çelişiyor), Speechmatics çevirisinin zaman bilgisi. Bir sayfa bunu açıkça söylerse kaydı tamamla.
   - 12 Ocak 2027: Gemini 4 modellerinde önbelleğe yazma 1,25 kat. Sayfalar bunu tarihiyle söylüyor. O gün doğrula, `scheduled_cache_write` değerini `cache_write_*` alanlarına taşı
     (Gemini Hydrogen dahil). Google, Helium'u Gemini 4 modelleri arasında sayıyor ama duyuruda adını vermiyor: ücret alınıyorsa ekle, notunu düzelt.
   - 15 Mart 2027: Cloudflare R2'nin eski abonelikleri de GB başına 0,0185 dolara geçiyor. `cloudflare-r2` notundaki "Older ones pay" cümlesini ve `web/src/lib/shareCards.ts` içindeki `r2Price` notunu kaldır.
   - 31 Mart 2027: Lemon Squeezy kapanıyor. O günden sonra `/payment-fees/` metinlerini geçmiş zamana çevir. 1 Aralık 2027'de Stripe'ın geçiş indirimi bitiyor.
   - 20 Ocak 2027: Vercel, Flat Rate CDN'deki ekiplerde de ISR yazmalarını Observability Plus olayı olarak faturalıyor. `/log-pricing/` içindeki "free until January 19, 2027" ayracını kaldır.
   - 14 Ocak, 22 Ocak ve 1 Nisan 2027: `/llm/shutdown-dates/` tarihlerini kaynak sayfalarda yeniden oku (`older_models.json` `shutdown`, `closing_models.json`). Metinler tarihten sonra da doğru kalacak biçimde yazıldı. Kapanan modelin fiyatı satıcının sayfasından silinirse kaydı olduğu gibi bırak, `last_verified` değişmez.
   - Azure MAI-Transcribe-2'nin saati 31 Aralık'a kadar kampanyayla $0.10. Sayfa 1 Ocak sabahı hâlâ kampanyayı gösteriyordu. Yeni fiyatı oku ve modeli `data/transcription.json`'a ekle, kampanya bitmeden ekleme.
   - 13 Şubat 2027: Deepgram'ın canlı ses kampanyası bitiyor (Nova-3 $0.0048, öncesi $0.0077). Fiyatı ve notu yeniden oku.
   - 10 Şubat 2027: gpt-image-2 kapanıyor. `/image-generation-pricing/` hesaplayıcısı onu o gün bırakıyor. Sonraki yayında cevap kutusunu, taşınma tablosunu, soruları ve açıklamayı geçmiş zamana çevir. 15 Mart'ta Gemini 2.5 Flash Image için de.
   - Görsel üretme: GPT-Image-2.6'nın model sayfası Batch'i desteklenmiyor diyor, fiyat listesinde Batch fiyatı var. Model sayfası değişince `batch_discount_pct` değerini 50 yap ve sayfadaki cümleyi kaldır.
   - 26 Şubat 2027: whisper-1 ve üç gpt-4o yazıya dökme modeli kapanıyor. `/speech-to-text-pricing/` hesaplayıcısı onları o gün kendiliğinden bırakıyor. Yazıları yeniden oku: tablo ve sorular geçmiş zamana, açıklamadaki whisper-1 fiyatı çıkmalı, paylaşım kartına yeni bir satır gelmeli.
   - 5 ve 17 Şubat 2027: Anthropic, Claude Opus 4.6 ve Sonnet 4.6 için en erken bu günleri veriyor. Kesin tarih duyurulduysa `shutdown` ekle.
   - 14 Ocak 2027: Copilot kod incelemesinde varsayılan Balanced yerine Adaptive oluyor. GitHub'ın belgesinde doğrula, `/github-copilot-credits/` cümlesini şimdiki zamana çevir.
   - 17 Mayıs 2027: Copilot'ta MAI Code 2 ve MAI Code 2 Flash iki katına çıkıyor (`data/copilot.json`).
   - 2027 başı (günü belli değil): Supabase kayıtları faturalamaya başlıyor. `data/log_costs.json` içindeki `not_yet` alanını kaldır, `/log-pricing/` cevabını ve Supabase kaydının notunu şimdiki zamana çevir.
     Neon da beta bitince kayıtlara fiyat koyacak.
   - Eski veritabanı sürümleri (`/database-extended-support/`, `data/old_versions.json`): 1 Şubat 2027'de Google ve Azure PostgreSQL 14 için, Azure ayrıca MySQL 8.0 için ücret almaya başlıyor; 1 Mart'ta AWS.
     Google'ın üçüncü yıl günü bizim hesabımız (destek başlangıcı artı iki yıl): 1 Şubat'ta PostgreSQL 9.6–12 ve MySQL 5.6–5.7 için iki kat fiyatın başlayıp başlamadığını Google'ın fiyat sayfasında ara, gün yazılırsa `third_counted` alanını kapat.
     31 Mart'ta PostgreSQL 11'in desteği AWS ve Azure'da bitiyor: tablodan çıkar. AWS'nin fiyat listesi PostgreSQL 14 ve sonrasını henüz ayrı satırda saymıyor, fiyat genel tablodan: 1 Mart'ta listeye bak. Azure, PostgreSQL 15 için gün verince ekle. 28 Şubat'ta Heroku Postgres 15 kapanıyor.
   - 1 Şubat 2027'ye kadar: MongoDB Atlas artışı bitiyor; kayıtta yeni fiyatlar var, artış cümlesini kaldır.
2. **Hetzner CX serisi.** 24 Aralık'ta satışta değildi, bu yüzden CPX fiyatlanıyor. Her vardiyada `node scripts/check-servers.mjs` çalıştır: fark yoksa
   `web/src/lib/serverLists.ts` içindeki faturalama kurallarını kaynaklarında oku ve `data/server_lists.json` tarihini yenile, CX geri gelirse `available` alanını aç ve CX23 ile CX33'ü `data/services/hetzner.json` içine geri ekle.
   OVHcloud'un stoğu saat içinde değişiyor: denetim "sold out" farkı gösterirse yalnız `sold_out` ve `available` alanlarını düzelt, metinler kendiliğinden değişir. Lightsail'in Mumbai, Sidney, Seul ve
   Tokyo aşım ücretlerinde AWS'nin iki sayfası çelişiyor; anlaştıkları gün o bölgeleri ekle.
   - DigitalOcean Postgres: plan değişikliği bütün hesaplara ulaşınca (`https://docs.digitalocean.com/release-notes/upcoming/dbaas-plan-changes/`) `digitalocean-postgres` notundaki
     "account by account" cümlesini kaldır. Yayılma geri çekilirse 8 GB ve üstü Standard fiyatlarını ekle.
   - Veritabanı sayfasında eksik olanlar: Amazon Aurora (tablolarda yok, yalnız bir soruda anlatılıyor), Azure, Railway ve Fly.io Postgres. AWS fiyatları `pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/` dosyasından okunuyor.
   - Barındırma sayfasında eksik olabilecekler: AWS Fargate (yük dengeleyicisiyle), Azure Container Apps, Coolify. Cloud Run bütün ay açık bir kapsayıcı olarak hesaplanıyor; istek başına ödenen hâli yalnız bir soruda. Cloud Run instances ön izlemeden çıkınca ya da Iowa'da satılınca hesaba girsin. `data/app_hosts.json` içindeki boylar satıcının listesinden elle seçildi;
     satıcı yeni bir boy eklerse kayıt kendiliğinden öğrenmez. Netlify Server ve Cloudflare Containers da belleğe göre satılıyor, tabloda yoklar. Hetzner CX geri gelirse orada da CPX yerine CX yazılır.
   - E-posta sayfasında eksik olabilecekler: Brevo, MailerSend, Mailtrap, Loops. SendGrid aşım fiyatları Twilio'nun PDF'inden geliyor (fiyat sayfasındaki "Download PDF"); her kontrolde oraya da bak.
3. **Auth0 50.000 kullanıcı üstü.** Auth0 bu sınırın üstünde fiyat yayınlamıyor (30.000 üstü yalnızca auth0.com/pricing.md içinde),
   hesap "uyan plan yok" diyor. Sayfa değişirse ekle. Cognito Lite'ın 1 milyon üstü fiyatı AWS sayfasında düz yazı değil; hesap 1 milyonda duruyor.
4. **Mistral 5 Flash ve Nano.** Fiyatları yayınlandı ama ikisi de önizlemede. Önizleme bitince ekle.
   - **Açık modeller: yayına hazır.** Eksik satıcılar: SambaNova (fiyat sayfası bulunamadı), Nebius (ağ kapalı), Amazon Bedrock. Eksik modeller: Mistral'in açık modelleri, Hy4, Step 5, Nemotron.
     Alibaba'nın fiyatı "Global" kapsamı, Qwen3.8 27B'de "International"; Qwen4 35B'nin önbellek fiyatı yalnız konsolunda yazıyor.
     Fireworks'ün toplu işleri 1 Ocak'ta hâlâ durdurulmuştu: `docs.fireworks.ai/guides/batch-inference` sayfasına her ay bak.
     DeepInfra'nın iki indirimi (Kimi K3.1 Pro %5, Qwen4 35B A3B %20) tarih vermiyor: her ay bak. Llama'nın Groq'ta fiyatı yok, yalnız sözleşmeyle.
   - Grok: `docs.grok.com` sayfalarının sonuna `.md` yazınca düz metin geliyor. Fiyatlar `developers/pricing`, kapanan adlar `developers/migration` altında.
5. **Scaleway kredi programı.** Sayfası otomatik okumayı reddediyor (403), kayıt 20 Aralık'tan kalma. Arama sonuçları
   Founders için 1.000 avro, Early için 9.000 avro ve Growth için 36.000 avroya kadar gösteriyor. Sayfa bir tarayıcıda okunmadan kayıt değişmez.
   Kayıt denetlenince `/about/` ve `/corrections/` sayfalarındaki "could not recheck" cümlesi kendiliğinden kalkar.

   - Her vardiyada `node scripts/scan-dates.mjs` çalıştır. `NEW` ve `CHECK` yazan satırların sayfasını oku (aynı gün için birden çok duyuru olabilir) ve fiyatı ya da kapanışı ilgilendireni
     `data/coming_changes.json` içine ekle. Tarihi geçen kayıtları silme: takvimlere abone olanlar var, bir satıcının son kaydı silinirse
     takvim dosyası da kaybolur. Sayfa geçenleri 60 gün "Just changed" altında gösterip sonra kendisi kaldırıyor.

## Sonra

- Eski sürüm ücreti alan başka hizmetler: Amazon EKS, ElastiCache, DocumentDB ve OpenSearch, Google Kubernetes Engine. Talep görünürse eski sürümler sayfasına ya da yanına.
- Vercel Fast Origin Transfer (GB başına 0,06 dolar) ve Netlify deploy kredisi hesapta yok.
- Netlify'da artan paket kredisinin sonraki aya devredip devretmediği bilinmiyor (docs.netlify.com bu ortamdan açılmıyor); hesap devretmediğini varsayıyor.
- 7 Ocak 2027'de Netlify Server genel kullanıma açılıyor (GB-saat başına 3 kredi). O gün sayfasında doğrula, gerekiyorsa kaydı güncelle.
- Coolify ile kendi sunucusunda barındırma seçeneği.
- Wasabi yeni hesaplara herkese açık dosya paylaşımını kapalı tutuyor olabilir: kendi belgesinden (`docs.wasabi.com`, bu ortamdan açılmıyor) doğrula, doğruysa kaydın notuna yaz.
- Depolama sayfasında soğuk saklama sınıfları, ABD dışı bölgeler ve Azure Blob Storage yok. Hetzner'in dolar fiyatı sayfasının kullandığı
  `website-price-api.hetzner.com/api/v1/products/CLOUD_84` (85: ek depolama, 86: ek trafik) adresinde; sayfanın düz metni yalnızca avro gösteriyor.
- Harcama sınırları: Cloudflare sınırı başka ürünlere de getireceğini yazıyor (R2 gelirse kayıt değişir). AWS'nin eski hesaplara sınır verip vermediği,
  duraklatılan projede S3 dosyalarının faturalanıp faturalanmadığı ve OpenAI otomatik yüklemesinin varsayılanı belgelerinde bulunamadı (`help.openai.com` bu ortamdan açılmıyor; AWS'nin belgeleri 1 Ocak'ta okundu, harcama sınırını anlatmıyor).
- SSO müşteri sayısı ana hesaplayıcıda da seçilebilsin; şimdilik yalnızca `/sso-pricing/` sayfasında. O sayfaya AWS Cognito gibi yeni kimlik servisleri eklenebilir.
- DeepSeek için yoğun olmayan saat payı: şu an bütün gün yoğun saat fiyatı kullanılıyor.
- Kodlama aboneliği mi API mi: Copilot artık kredisini token fiyatıyla yayınlıyor ve sayfası var (`/github-copilot-credits/`). Claude Code ve Codex kotalarını token olarak yazmıyor, onlar için başa baş noktası verilemez. Bütün araçların planları `/ai-coding-pricing/` sayfasında.
  Orada eksik kalanlar: Google AI Ultra'nın ikinci kademesinin fiyatı, Gemini Team ve JetBrains planlarında SSO, JetBrains'in kurumlara yıllık fiyatı. Satıcının sayfası açıkça söylerse ekle.
  Bu planlar sık değişiyor: Grok Build, Devin ve Antigravity kayıtlarını ayda bir yeniden oku.
- Vektör sayfalarında olmayanlar: Cohere (fiyat sayfası çağrı başına fiyat göstermiyor), Jina (sitesi otomatik okumayı reddediyor), Qdrant Cloud (fiyat yalnızca hesaplayıcısında),
  Amazon'un gömme modelleri (fiyatlar sayfaya ayrıca yükleniyor). Eklenebilecekler: Neon ve başka Postgres sunucuları (kendi ölçümleri gerekir), MongoDB Atlas Vector Search.
- 14 Mayıs 2028: gemini-embedding-001 kapanıyor. `/embedding-pricing/` hesaplayıcısı onu o gün bırakıyor.
- `/sandbox-pricing/` sayfasında olmayanlar: Northflank, Blaxel, Beam ve Runloop (fiyat sayfaları okunmadı).
  DigitalOcean Harness Runtime önizlemeden çıkınca notunu güncelle.
  Daytona Tier 1'in belleği aynı sayfada hem 10 hem 20 GB yazıyor (10 kullanıyoruz).
- `/ai-agent-cost/`: Claude Code'un geliştirici başına günlük ortalaması (13 dolar) ve önbelleğin ömrü sayfanın metninde duruyor, veri dosyasında değil: üç ayda bir `code.claude.com/docs/en/costs`
  ve satıcıların önbellek sayfalarından (`cache_rules.source_url`) yeniden oku. 12 Ocak'tan sonra "From January 12, 2027" cümlesini şimdiki zamana çevir.
  Eklenebilir: Batch fiyatı, başarısız denemelerin payı, yoğun olmayan saat.
- `/search-api-pricing/`: metinler Google'ın 1 Ocak 2027 kapanışını tarihe bakarak kendiliğinden geçmiş zamana çeviriyor. 1 Ocak'ta Google'ın sayfası hâlâ kapanışı 1 Ocak olarak yazıyordu.
  Olmayanlar: Mistral'ın web araması (fiyatı sayfasından okunamadı), Exa ve Linkup'ın derin aramaları, Bright Data, DataForSEO, SearchApi (okunmadı). Cloudflare'in arama API'si beta'dan çıkınca fiyatını yeniden oku.
  Sonuç başına ek ücret (Exa, Parallel, Firecrawl) hesaplayıcıda yok, tabloda yazıyor.
- `/background-job-pricing/`: 30 Haziran 2027'den sonra Vercel Cron Jobs kendiliğinden Schedules'a geçiyor: `cron_services.json` içindeki eski kaydı kaldır, Schedules ve Vercel Queues beta'dan çıkınca notlarını düzelt.
  1 Şubat 2027'de Temporal'ın tek başına çalışan activity'lerinin dışa aktarımı ücretli oluyor. Olmayanlar: Google Pub/Sub, Fly.io'nun zamanlanmış makineleri, Netlify'ın zamanlanmış işlevleri (belgeleri buradan açılmıyor),
  Temporal'ın depolaması (metinde var, hesapta yok). Inngest milyon başına düşen fiyatın basamaklarını yayımlamıyor (`at_most`); Vercel bir kuyruk mesajının kaç işlem olduğunu yazmıyor (3 sayıyoruz).
- Vercel Token Pass (18 Aralık'ta değişti): 5 dolara ayda 100, 20 dolara 200 dolarlık açık model kullanımı. Copilot sayfasına benzer bir hesap olabilir.
- Cloudflare Email Service beta'dan çıkınca kaydın notunu, SOC 2 listesine girince `soc2_included` alanını güncelle.
- `/log-pricing/`: Sentry'nin kayıt saklama süresi fiyat sayfasında yazmıyor (`docs.sentry.io` bu ortamdan açılmıyor). Better Stack, Axiom, Grafana Cloud ve Datadog eklenebilir; sayfaları buradan okunamadı.
- Deno Deploy (nisanda kapanıyor) ve Val Town (10 Ocak) taşınma sayfası: talep zayıf, tarihler yalnızca arama sonucundan.
- Avroyla satan sunucular için ayrı tablo: netcup, Scaleway, Hetzner ve OVHcloud (son ikisinin avro fiyatı `data/server_lists.json` içinde var). netcup'ın fiyatı KDV'li gösteriliyor, IPv4 ayrı.
  Contabo sitesini otomatik okumaya kapatmış, bu yüzden eklenemiyor.
- Heroku Postgres Advanced'ın ek depolaması faturalama belgesinde GB başına 0,30 dolar, eklenti sayfasında 0,20 dolar. Kayıt 0,30 kullanıyor; satıcı düzeltince güncelle.
  Heroku Performance dyno'ları taşınma hesaplayıcısında yok: kendi işlemcileri var, bellekle karşılaştırılamaz.
- `/payment-fees/`: Creem kayıtlı kart taşımayı geliştiriyor, Dodo'nun fiyat sayfası ile soru sayfası PayPal konusunda çelişiyor. Kayıtlar kontrol edilirken ikisine de bak.
  ABD dışındaki satıcının ödeme alma kesintisi (Paddle 15 dolar, Lemon Squeezy %1, Polar en çok %1,25) metinde var, hesapta seçilemiyor.
- `/kubernetes-pricing/` sayfasında olmayanlar: Vultr, Scaleway, OVHcloud ve Civo (fiyat sayfaları ya da API'leri okunamadı veya bakılmadı), Arm sunucular, GKE Autopilot ve AKS Automatic hesabı, Google'ın N1 ve N2 sunucularındaki kendiliğinden gelen indirim, DigitalOcean'ın boyu ayrı ayrı seçilen v5 sunucuları.
  Sunucu listesi, 16 işlemci ve 64 GB'a kadar her boyun en ucuzu: yeni bir aile çıkınca satıcının bütün listesinden yeniden seçilmeli.
  Sürüm tarihleri her ay değişebilir: EKS, GKE, AKS, DigitalOcean ve Linode yeni sürüm çıkarınca `kubernetes_hosts.json` içindeki `versions` listesine ekle. GKE 1.34'ün normal desteği 25 Ocak'ta bitiyor.
- `/redis-pricing/` sayfasında olmayanlar: Aiven, Redis Cloud Pro (ayda en az $200), Azure'un Compute ve Flash boyları, Memorystore for Valkey'in çok parçalı kurulumu, ElastiCache'in Frankfurt fiyatları.
  Azure Managed Redis'in 175 GB'tan büyük boyları önizlemede; genel kullanıma açılınca ekle. Railway'in satırı işlemci ücretini içermiyor.
- `/cloud-support-pricing/` sayfasında bilinmeyenler: MongoDB'nin Enterprise ve 1 saatlik seçeneğinin en az tutarı, Heroku Success Plan fiyatları, Fly.io Premium'un gece de geçerli olup olmadığı,
  seçim yapmayan eski AWS Business Support hesaplarına ne olduğu. Vultr, Oracle Cloud ve Alibaba okunmadı. AWS'nin eski oranları yalnız Arapça fiyat sayfasındaydı; o sayfa güncellenince kaynak bağlantısını kaldır.
- `/price-changes/`: listede olmayan, satıcı sayfası buradan açılmayan duyurular: JetBrains abonelikleri (1 Şubat 2027) ve Val Town'ın kapanışı (10 Ocak 2027). RSS'e de eklenebilir,
  ama ilk gün 27 kaydı birden göndermeden. Yeni bir kayıt eklerken hizmeti bizde varsa `service_ids` yaz.
