# Vardiya kaydı

En yeni vardiya üstte. Yalnızca ürün işi yazılır; trafik ve kullanıcı rakamları sohbetteki raporda kalır.

## 1 Ocak 2027, sürümden sonra (sonraki sürüme girecek)

- `/redis-pricing/`: dokuz satıcının 13 Redis ve Valkey teklifi, veri ve komut sayısına göre, yedekli ve yedeksiz. 1 GB ve 50 milyon komutta ayda $5 ile $200 arası. Hesap iki motorda da var ve AWS'nin iki örneğini veriyor.
  Tabloda verinin kaç GB'a sığdığı, yedek, diske yazma ve bellek dolunca ne olduğu da var. ElastiCache'in Redis 4, 5 ve 6 için ek ücreti (%80, üçüncü yılda %160) ayrı bölümde. Takvime iki kayıt eklendi: ElastiCache Redis 6 (1 Şubat) ve Azure Cache for Redis Enterprise (31 Mart).
- `/kubernetes-pricing/`: EKS, GKE, AKS, DigitalOcean ve Linode'da bir kümenin tamamı: küme ücreti, sunucular, disk, genel adres ve bir yük dengeleyici. Üç küçük sunucuyla ayda $82 ile $347 arası. Hesap iki motorda da var (`estimate_kubernetes`).
  Eski Kubernetes sürümünün ek ücreti (küme başına ayda $365) ve altı sürümün beş sağlayıcıdaki tarihleri ayrı bölümde. Takvime üç kayıt eklendi: EKS 1.32'nin sonu (23 Mart), EKS 1.35'in ek ücreti (27 Mart), Azure'un eski kümeleri kendiliğinden yükseltmesi (1 Haziran).
- Kubernetes sayfasının incelemesi 12 hata buldu, hepsi düzeltildi. En önemlisi: bol bellekli sunucuları yalnız Google için listelemiştik, 16 GB isteyen bir küme bu yüzden Linode ve DigitalOcean'da iki katına yakın görünüyordu.
  Azure'un varsayılan diski de 8 işlemciden sonra büyüyor. Linode'un kuralları okunabiliyormuş, adresi aranmamıştı.
- Öğrenilen: "en ucuzunu seçiyoruz" diyen bir sayfada satıcının listesi elle seçilmez. Bütün liste okunur, her boyun en ucuzu programla bulunur.
- `/hosting-pricing/`: Google Cloud Run ve Amazon Lightsail kapsayıcıları eklendi. Cloud Run bütün ay açık kalınca 1 GB için ayda $47, istek başına ödenince az ziyaretçide ücretsiz. Trafiğin GB fiyatı artık basamaklı olabiliyor (`egress_steps`).
- Hesap kodu üçe ayrıldı: `pricing.ts` ana sayfanın kullandığı, `projectPricing.ts`, `toolPricing.ts` tek sayfalık hesaplayıcılar. Ana sayfanın betiği 54 kB'tan 48'e indi. Yeni bir hesaplayıcı artık ana sayfayı büyütmüyor.
- Bu üç işin incelemesi üç hata daha buldu, düzeltildi: Google'ın tek kopya için ön izlemedeki ucuz yolu (Cloud Run instances, listede ayda yaklaşık $6) sayfada yoktu, AWS ve Azure'da az işlemcili bol bellekli dört sunucu listeye girmemişti, Linode'un normal desteği bir yıl değil dokuz ay.
- Öğrenilen: "en ucuzu seçiyoruz" kuralı, listeyi çıkaran süzgeçten bağımsız ikinci bir taramayla denenmeli. Süzgeç bir aileyi baştan dışarıda bırakırsa hesap bunu göstermiyor.
- Takvime Heroku Key-Value Store 7.2'nin sonu (19 Şubat) eklendi.
- Öğrenilen: plan adındaki bellek veriye ayrılan bellek değil. DigitalOcean'da 1 GiB'ın yarısı, ElastiCache'te dörtte üçü kalıyor; Redis Cloud'da yedek kopya planın yarısını alıyor. Boy karşılaştıran her sayfada önce bu soru sorulmalı.
- Bağımsız inceleme Redis sayfasında 12 hata buldu, hepsi düzeltildi: DigitalOcean'ın diske yazmadığı ve 43,7 GB'ın üstü olmadığı yanlıştı (Memory Optimized planları bir sekmenin arkasındaydı), ElastiCache'in küçük boylarında AWS'nin üretim önerisi (%30 ve %50 boş bellek) sayılmıyordu, Redis Cloud'da başka bölgedeki yedek diğerlerinin aynı bölgedekiyle karşılaştırılıyordu.
- Öğrenilen: fiyat sayfasındaki sekmeler metne dökülünce kaybolur. Plan listesi sayfanın içindeki veriden okunmalı, orada kaç tür plan olduğu da sayılmalı.
- Öğrenilen: fiyat büyüdükçe düşebilir. Google'da 5 GiB, 3 GiB'tan ucuz. Motor "sığan en küçük" değil "sığan en ucuz" boyu seçmeli.
- `/database-extended-support/`: eski PostgreSQL ve MySQL sürümlerinin Amazon RDS, Aurora, Google Cloud SQL ve Azure'daki ek ücreti, her sürümün tarihleriyle ve "yükseltene kadar ne öderim" hesabıyla.
  ABD'de işlemci başına saatte $0.10 (AWS) ya da $0.07 (Google, Azure), üçüncü yılda iki katı. En küçük RDS sunucusunda ek ücret sunucunun sekiz katı. Hesap iki motorda da var ve AWS'nin kendi örneklerini veriyor.
  Ücret almayan dört barındırıcının eski sürümlere ne yaptığı da sayfada. Takvime üç kayıt eklendi: Azure'da PostgreSQL 14 ve MySQL 8.0, Heroku Postgres 15.
- Sayfanın incelemesinden: AWS'de veritabanı kapalıyken ücret duruyor, bunu belge değil fiyat sayfası yazıyor. Destek bitince yükseltme başarısız olursa AWS veritabanını silebiliyor. RDS ile Aurora'nın belgeleri aynı başlığı taşıyor ama kuralları ayrı; birinin cümlesi öbürüne yazılmamalı.
- Öğrenilen: "ABD'de şu kadar" demek için bütün ABD bölgelerine bakılmalı. Ek ücret bazı bölgelerde %30'a kadar fazla.
- Paylaşım resminde iki değer üst üste çizilebiliyordu; artık derleme hata veriyor.
- Öğrenilen: satıcı bir fiyat yazıp günü yazmıyorsa (Google'ın üçüncü yılı) günü biz sayıyoruz, sayfada "about" diyoruz ve takvime koymuyoruz.
- `/cloud-support-pricing/`: AWS, Google Cloud, Azure, DigitalOcean, Fly.io, OVHcloud US ve MongoDB Atlas'ın destek planları, hesaplayıcıyla. AWS, Developer ve Business Support'u bugün kapattı.
  Yerine gelen Business Support+ faturanın %9'u, hesap başına en az $29. Eski Business müşterisi her faturada daha az, eski Developer müşterisi üç katına kadar fazla ödüyor.
  10 küçük barındırıcıda desteğin hangi planla geldiği de tabloda. Hesap iki motorda da var ve AWS'nin kendi örneğini ($20.000 faturada $1.600) veriyor.
- Sayfanın incelemesinden: Azure Unified'ın açık fiyatı varmış (yılda en az $50.000), fiyat sayfasından bir bağlantı uzakta. "Açık fiyatı yok" yazmadan önce o sayfadaki bütün fiyat bağlantıları açılmalı.
  AWS'nin yeni giriş düzeninde kurallar ayrı: bütün projelere tek ücret, istenince iptal. `check-site.mjs` artık aynı sayfada iki kez geçen `id`'yi de yakalıyor.
- Öğrenilen: "satıcı söylemiyor" ayrı bir değer olmalı. Destek saatleri önce evet/hayır tutuluyordu ve Fly.io'nun sessizliği "gece cevap yok" gibi görünüyordu.
- Astro 5'ten 7'ye geçildi. 264 sayfanın metni ve bütün paylaşım resimleri öncekiyle aynı. `npm audit` uyarısı 9'dan 5'e indi; kalanlar yalnız derlemede çalışan `svgo`'dan geliyor.
- Öğrenilen: sharp 0.35'te 16'dan fazla renk istenince resim %60 büyüyor. Bir kütüphane yükseltmesinden sonra yalnız görünüme değil, `dist` boyutuna da bakılmalı: trafik krediyle ödeniyor.
- AWS'nin belge sitesi ilk kez buradan okunabildi ve üç şeyi değiştirdi. Lambda MicroVM'in en küçük tabanı 1 değil 0,25 işlemci: 1 işlemcili ortamı iki katından pahalı gösteriyorduk.
  AgentCore oturumu 4 değil 8 GB'a kadar çıkıyor. RDS'te PostgreSQL 14, 1 Mart 2027'de ek ücretli oluyor (2 işlemcide ayda $146); takvime eklendi.
- Öğrenilen: fiyat sayfası bir sınırı yazmıyorsa varsayımla hesaplanan satır, belge okununca ilk düzeltilecek yerdir. Böyle satırlar BACKLOG'da durmalı.
- Kredi programları: AWS'nin ücretli plandaki hesap koşulu ve Google'ın çalışan ilk sürüm ve iş modeli koşulu kayıtlarda yoktu, eklendi. Scaleway ve OVHcloud sayfaları okunamadı, tarihleri değişmedi.
- 320 piksel genişlikte fatura çubuğu artık kesilmiyor.

## 1 Ocak 2027: büyük sürüm

- Yayınlanan: aşağıdaki Aralık işlerinin tamamı, 81 yeni sayfa (181'den 262'ye).
- O sabah satıcı sayfalarında okunup uygulananlar: Gemini 3.8 Flash ve 3.6 Flash iki katına çıktı, Gemini 3.8'in iki ses modeli de. FLUX 3.1 Image indirimi bitti. Clerk dizin eşitlemesi ücretli oldu.
  Vultr'da iki sunucunun São Paulo'daki satışı değişti.
- Öğrenilen: planlanmış fiyatı olan model kalmayınca `llms-full.txt.ts` tür denetiminden geçmedi, çünkü türler paketin o günkü içeriğinden çıkıyordu. Paketi kullanan kod `Dataset` türüyle okumalı.
  1 Ocak provası tür denetimini çalıştırmıyordu, bu yüzden hata yayın sabahı çıktı.

## Vardiya arası: 27, 28, 29, 30 ve 31 Aralık 2026 (1 Ocak sürümüne girdi)

**Üretilen:**
- `/postgres-pricing/` artık Amazon RDS ve Google Cloud SQL'i de fiyatlıyor (sekiz Postgres hizmeti). Üç yeni karşılaştırma ve iki alternatif sayfası var. En küçük RDS sunucusu $11.68,
  ama 20 GB en az depolama ve AWS dışındaki uygulamanın genel adresiyle $17.63. 8 GB bellekte RDS $100.12, Cloud SQL $106.68, PlanetScale $50.
  RDS'in db.t4g sunucuları işlemcinin yalnız bir bölümünü sürekli verir; Google paylaşımlı işlemcili iki sunucusunu canlı kullanım için önermiyor, bu yüzden `testing_only`.
  Fiyatlar AWS'nin herkese açık fiyat dosyasından ve Google'ın fiyat sayfasından. RDS'te eski Postgres sürümünün ek ücreti iki işlemcide ayda $146; 12 sürümü için 1 Mart 2027'de iki katına çıkıyor.
- Aynı eklemenin incelemesinden: hesap doğruydu, sunucu seçimi değildi. 16 ve 32 GB'de iki satıcının daha ucuz ve tam işlemcili türü var (RDS `db.r6g` ve `db.x2g`, Cloud SQL N4: 16 GB $204 değil $144).
  İki satıcı aynı ölçütle fiyatlanmalı: her boyda satılan en ucuz tür. Bir satıcının yenisi ötekinin ucuzuyla karşılaştırılınca kazanan değişiyordu. N4'ün diskinde hazır gelen hız ayrıca ücretli ($22.40 ile $148 arası).
  Google yeni veritabanında pahalı Enterprise Plus sürümünü hazır seçiyor; sayfalar artık uyarıyor. Bir sunucu ailesinin fiyatı yazılırken her bellek boyunda satıcının bütün türleri taranmalı.
  Supabase'in ücretsiz projesi yalnız kullanılmayınca değil, az sorgu alınca da duruyor: yayındaki kural düzeltildi.
- Yazı tipi artık kendi sitemizden geliyor, Google Fonts'tan değil: sayfalar başka hiçbir siteden dosya yüklemiyor ve `check-site.mjs` bunu denetliyor. Sayfa açılırken yazıların kayması da bitti
  (yavaş bağlantı denemesinde 0,54'e varan kayma sıfıra indi; ölçüleri ayarlanmış yedek yazı tipi `fonts.css` içinde). Küçük dokunma hedefleri ve soluk yazılar da düzeltildi (axe-core ile 69 sayfada).
- Netlify ücretsiz planda her sayfanın sağ altına kendi rozetini koyuyor; `web/dist` içinde görünmez, yalnızca canlıda görünür. Telefonda fatura çubuğunu örtüyordu: çubuk artık üst kenarda, alt bilgide de rozete yer var.
  Alt kenara sabitlenen yeni bir şey koyma.
- Tarayıcıya giden veri: hesaplayıcılar `sso`, `free_trial` ve `rss_url` alanlarını artık almıyor, SSO sayfasının kendi parçası var (`virtual:data/sso_services`).
- Google'ın harcama sınırı yalnız Gemini API, Agent Platform, Cloud Run ve Cloud Run functions için var; belge artık bunu açıkça yazıyor.
- `/background-job-pricing/` ikinci incelemesinden: Render'da bir hizmet dakikada 16 (Hobby) ya da 32 (Pro) işlemcilik yeni iş başlatıyor. Bu, API sınırından çok daha dar ve yalnız fiyat sayfasında yazıyor.
  Cloudflare'in $5'ı işlemci süresini içeriyor.
- `/background-job-pricing/`: arka plan işleri, kuyruklar ve cron kaça. 14 hizmet, 11 cron hizmeti ve hesaplayıcı (iş sayısı, kaydedilen adım, işin süresi). Arama "inngest", "qstash" ve "cron" için hiçbir şey bulmuyordu.
  Her satıcı başka şey sayıyor: 3 adımlı bir iş Cloudflare'de 3 adım, AWS'de 5 geçiş, Vercel'de 12 olay. 100.000 iş Hatchet'te $0, Upstash'te $3, Inngest'te $99: Inngest'in $0 ile $99 arasında planı yok.
  Veri `job_services.json` ve `cron_services.json`, hesap iki motorda (`estimate_jobs`); testler satıcıların kendi örnek hesaplarıyla karşılaştırıyor. AWS'nin fiyat sayfaları sayıları sonradan yüklüyor,
  bu yüzden fiyatlar Amazon'un herkese açık fiyat dosyasından okundu. Aynı dosyalar RDS için de kullanılabilir.
- Aynı sayfanın incelemesinden: fiyatlar ve hesap doğruydu, koşullar eksikti. "Beklemek ücretsiz" yalnız hizmetin kendi bekleme işlevi için geçerli, bir API'yi beklemek ücretli. Cloudflare işlemci süresini de sayıyor.
  Render'ın küçük bir en az ücreti (`min_seconds`) ve dakikada 50 işlik Hobby sınırı, Railway cron'un 5 dolarlık plan şartı ve Temporal zamanlamasının iki ek işlemi eklendi. Fiyat sayfasının yanında sınırlar sayfası da okunmalı.
- `/ai-coding-pricing/`: yapay zekâ kodlama araçları kaça. 11 araç, 63 plan ve bütçeye göre hesaplayıcı (kişi sayısı, kişi başı en çok kaç dolar, yıllık ödeme, SSO).
  Arama "cursor" ve "windsurf" için hiçbir şey bulmuyordu. Cursor'ın adı Grok Build oldu, $20'lık planı yeni müşteriye kapalı ve yeni planlar Claude ile GPT'yi içermiyor; Windsurf artık Devin Desktop.
  Büyük plan yalnız Grok Build, Copilot ve JetBrains'te kullanım başına ucuzluyor. Claude Max ve ChatGPT Pro, ücretleri kadar API kredisi veriyor. Veri `coding_plans.json`, hesap iki motorda (`estimate_coding`).
  Arama sonuçları ve haber siteleri hâlâ eski Cursor ve Windsurf fiyatlarını yazıyor: yalnız satıcının sayfası geçerli. Copilot planları `copilot.json` ile aynı olmak zorunda, yükleyici denetliyor.
- Aynı sayfanın incelemesinden: hesap doğruydu, cümleler değildi. "En az ödeyeceğin" diye yazılan tutar her aracın en büyük planından seçiliyordu; en ucuz plan artık ayrıca aranıyor.
  Augment'in modellere eklediği %40 ücret (`model_fee_pct`), takım başına $500 API kredisi sınırı ve herkese açık fiyatı olan beş kurumsal plan eksikti. Yalnız koltuk satan plan (`usage_extra`) ancak başka plan yoksa öneriliyor.
  JetBrains AI Assistant'ın 8 Ocak 2027'de biten desteği `coming_changes.json` içine girdi. Satıcının yardım sayfası kadar "geçiş" sayfası da okunmalı.
- İkinci incelemesinden: Gemini Enterprise satış ekibine sormadan da alınabiliyor (Google'ın fiyat sayfası bunu söylemiyor, lisans belgesi söylüyor), Copilot'un $0'lık kurumsal koltuğu eksikti.
  Başlık artık yalnız içinde kullanım olan planları sayıyor; `llms-full.txt` koltuk sınırlarını da yazıyor.
- `/open-model-pricing/`: aynı açık model hangi şirkette kaça. 20 model, 13 satıcı, 94 fiyat, hesaplayıcı ve yedi ailenin kendi sayfası (gpt-oss, Kimi, GLM, DeepSeek, Qwen, Llama, MiniMax).
  Arama bu adların hiçbirini bulmuyordu. gpt-oss-120b DeepInfra'da ayda $2.78, Cerebras'ta $22.50; yeni modellerde ise fark neredeyse yok (Kimi K3.1 Pro $132.53 ile $139.50 arası).
  Farkı en çok tekrar eden girdinin fiyatı açıyor: kodlama ajanı örneğinde Qwen3.8 27B $66 ile $561 arasında. Veri `open_models.json` ve `model_hosts.json`, hesap iki motorda (`estimate_hosted`).
- Açık modellerin incelemesinden: listedeki fiyatlar doğruydu, ama eksik satırlar vardı. Alibaba ve MiniMax başka şirketlerin modellerini de satıyor.
  Bir model yapımcısının fiyat sayfasında başkalarının modelleri de aranmalı. MiniMax M3'ün 512.000 token üstündeki iki kat fiyatı (`long`), cevabın uzunluk sınırı (`max_output_tokens`) ve "tekrar eden girdi
  daha ucuz olabilir" durumu (`cached_at_most`, toplam "at most" görünür) artık veride. "Ücretsiz GLM yok" yanlıştı: Z.ai'nin iki eski Flash modeli ücretsiz.
  Grok'un önbellek anahtarı Chat Completions'ta `x-grok-conv-id` başlığıyla gönderiliyor.
- Aynı sayfaların ikinci incelemesinden: Fireworks toplu işleri durdurmuş, fiyat sayfası bunu söylemiyor, rehberi söylüyor. Alibaba'nın iki sayfası Kimi K3.1 Pro'nun önbellek fiyatında çelişiyor
  ($0.184 ve girdinin %20'si); yüksek olanı sayıp çelişkiyi yazıyoruz. Bir kural kaynağının başındaki uyarı kutusu da okunmalı.
- Aynı modelin satıcıları ağırlıkları farklı sıkıştırıyor (4, 8, 16 bit) ve çoğu bunu yazmıyor. Sayfa yazanı gösteriyor, yazmayanı da söylüyor.
- xAI'ın Grok modelleri: `/llm/grok/`, Grok 4.7, 4.6, 4.5 ve 4.3 sayfaları, üç karşılaştırma, harcama sınırı ve ses modelleri (yazıya dökme saatte $0.10, canlı $0.20; metinden sese milyon karakter $15).
  Arama "grok" için hiç dil modeli bulmuyordu. İki varsayım bozuldu ve sayfaların kendi denetimi ya da okuma gösterdi: toplu işlem indirimi herkeste %50 değil (xAI %20), uzun istem fiyatı
  da xAI'da 200.000 token'ın üstünde değil, tam 200.000'de başlıyor. Eşik 199.999 olarak kayıtlı, sayfada "from 200,000" yazıyor (`longFrom`).
- Grok'un incelemesinden: fiyatlar doğruydu, altı metin düzeldi. Önbellek kendiliğinden çalışıyor ama xAI anahtar göndermeyenin çoğu zaman tam fiyat ödediğini yazıyor. "En fazla 24 saat" toplu işlem süresini
  yalnız OpenAI ve Anthropic sınır olarak veriyor; artık her yerde "can take a day". Eski Grok adları aranınca bulunuyor. `check-parity.mjs` artık güncel modellerin uzun istem eşiğini iki yanından deniyor.
- Copilot sayfası artık Grok'u xAI'ın kendi fiyatıyla karşılaştırıyor: Grok 4.5'te önbellekten okunan girdi Copilot'ta $0.50, xAI'da $0.30.
- Her sayfanın üstünde arama kutusu ve `/search/` sayfası: hizmet, model, sunucu boyu, kredi programı ve kapanış tarihleri tek yerde, fiyatlarıyla. Yazım hatasını düzeltiyor ("versel"), "gpt4o" ile
  "gpt-4o" aynı. Liste derlemede veriden çıkıyor (`searchIndex.ts`, `/search.json`); `check-site.mjs` her sonucun var olan bir yere gittiğini, fiyatının o sayfada yazdığını ve 17 örnek sorunun doğru sayfayı
  bulduğunu denetliyor. Bu denetim, GitHub Actions'ın büyük makinelerinden dokuzunun fiyatının kendi sayfasında yazmadığını gösterdi; eklendi. "Son kontrol" tarihleri üst menüden alt bilgiye indi.
- Aramanın incelemesinden: fiyatlar doğruydu, ama kısaltırken koşullar düşmüştü. Wasabi "$0.0078/GB" görünüyordu, oysa en az $7.99; Auth0 için en ucuz ücretli plan yerine $2,100'lık plan yazıyordu.
  "vercel pro" hizmet yerine bir kampanyayı buluyordu. Artık alt sınır, "not for business", kapanış tarihi ve ücretsiz kullanıcı sayısı sonuçta yazıyor, plan adları aranıyor, bu sorular denetimde.
- Ana sayfa ve fiyat uyarıları sade İngilizceye çevrildi: "CLIFF / NOTICE / CLEAR" yerine uyarı sayısı ve uyarılara bağlantı, "Per-seat deploying tax" yerine "Each person who deploys costs $20/mo".
  Önce sert sınırlar listeleniyor. Kredi grafiği eskiden kredi 2. ayda bitse bile çizgiyi 12. aya koyuyordu; artık bittiği ayı söylüyor. Aynı metinler hizmet, karşılaştırma ve alternatif sayfalarında da değişti; rakamlar aynı.
- Bu metinlerin incelemesinden: rakamlar doğruydu, sadeleştirirken bazı koşullar kaybolmuştu (Cloudflare'in sınırı yalnız Worker istekleri için, MongoDB'nin fiyatı bir küme için). Uyarısı olmayan hizmete
  "fiyatı sıçratan bir kural bilmiyoruz" yazmak Firebase'de yanlıştı; artık "uyarı listelemiyoruz" ve satıcının notu. Kredi grafiği son ayda biten krediyi de doğru gösteriyor (189 durum denendi).
  Vercel Hobby'nin sınırı "para kazanan uygulama" değil, "kişisel ya da ticari olmayan kullanım": kutunun ve uyarının metni buna göre değişti. `/credits/` ve plan tablolarının başlıkları da sadeleşti.
- Recraft V2'nin kapanışı (31 Aralık) eklendi: `scan-dates.mjs` göstermişti.
- 1 Ocak veri değişikliği bir kopyada, saat o güne alınarak prova edildi. Bir Rust testi canlı Gemini fiyatına bağlıydı; artık kendi verisini kullanıyor.
- `/vps-pricing/`: aynı sunucu altı satıcıda, belleğe, işlemciye, diske, trafiğe ve konuma göre (`estimate_server`). Vultr (105 boy), Linode (31), Amazon Lightsail (25) ve OVHcloud (4)
  için ayrı fiyat sayfaları. Satıcının tükendi dediği boyun fiyatı görünüyor ama hiçbir zaman "en ucuz" sayılmıyor.
- OVHcloud'un fiyatı rakiplerinin dörtte biri, ama kendi stok servisi neredeyse her boyu tükenmiş gösteriyor; Kanada'daki son boy bir saat içinde bitip geri geldi. Ucuz bir fiyat,
  satın alınamıyorsa yanıltır: fiyat eklerken stok da okunmalı.
- İki incelemeden: fiyatların hepsi doğruydu, ama Vultr'ın VX1 serisi (16 GB'tan sonra daha ucuz) ve Lightsail'in kendi işlemcili boyları eksikti, sayfa ikincisi için "satmıyor" diyordu.
  OVHcloud'un tükenen fiyatları görünürken Hetzner'inkiler gizliydi; artık her satıcı için parantez içinde. Stok değişince yayını durduran denetim yerine cümle koşula bağlandı.
  Canlıdaki "DigitalOcean 1 GB'ın üstünde daha pahalı" cümlesi yalnız Helsinki için doğruydu: düzeltme kaydı eklendi.
- Üçüncü inceleme: fiyatların hepsi yine doğru. VX1'in saatlik tavanı olmadığı fiyat satırında, Hetzner düzeltmesinde Nürnberg, OVHcloud cevabında stok cümlesinin yeri düzeldi. İki test ve sayfa açıklaması
  satıcının o günkü stoğuna bağlıydı; Hetzner'in ucuz boyları geri gelse yayın dururdu. Artık stoğu değiştirilmiş bir kopyada da geçiyorlar.
- `scripts/check-servers.mjs` artık altı satıcının 246 boyunu ve OVHcloud'un stoğunu yaklaşık 7 saniyede karşılaştırıyor. `check-parity.mjs` motoru bir kez derliyor: 55 saniyeden 22 saniyeye indi.
- `/services/hetzner/`: Hetzner Cloud'un 26 sunucusunun hepsi, dört bölgede dolar ve avro fiyatı, içindeki trafik ve satışta olup olmadığıyla (`data/server_lists.json`). Sayfa eskiden yalnız
  Helsinki'deki yedi CPX boyunu gösteriyordu. Kapalı sunucunun, yedeğin ve eski fiyatlı sunucunun nasıl faturalandığı da Hetzner'in kendi belgesinden. `scripts/check-servers.mjs` listeleri birkaç saniyede satıcıyla karşılaştırıyor.
- `/services/digitalocean/`: 55 Droplet boyu, kapalı Droplet'in faturası ve saatlik v5 Droplet'lerin fiyatı. DigitalOcean'ın sayfası normal işlemcili listeyle açılıyor; 8 GB için daha ucuz olan
  AMD boyu orada görünmüyor.
- `/compare/hetzner-vs-digitalocean/`: belleğe ve konuma göre en ucuz sunucu tablosu. Hetzner'in üstünlüğü konuma bağlı: Helsinki'de çoğu boyda ucuz, ABD'de küçük boylarda pahalı.
- Bu iki listenin incelemesinden: fiyatlar doğruydu, onlardan çıkarılan cümle değildi ("Avrupa'da 2 GB'tan sonra ucuz" yalnız Helsinki için doğruydu). Cümleler artık listeden üretiliyor;
  satıcı fiyatı değiştirince yayın durmuyor, cümle değişiyor. Droplet'lerin her konumda satılmadığı ve hangi boyların listede olmadığı da yazıyor.
- Better Auth'un Vercel'e katıldığı ve Tigris'i Dropbox'ın aldığı kayıtların notunda; ikisi de satıcının kendi duyurusundan.
- Fiyat denetimi (on iki kayıt): hiçbir satıcı fiyat değiştirmemiş. İki metin düzeldi: MongoDB'nin SOC 2 raporu Atlas'ın tamamını kapsıyor, ayrılmış sunucu şart değil;
  Dodo Payments uluslararası SWIFT transferinden kendisi de ücret kesiyor.
- `/hosting-pricing/`: aynı uygulama on barındırma hizmetinde. Konteyner ve sunucular belleğe göre, Vercel, Netlify ve Cloudflare istek sayısına göre; trafik, ekip ve SOC2 ile.
  Diğer sayfalar uygulamayı kullanıcı sayısından boyutlandırıyor, burada satıcının gerçek boyları var (`data/app_hosts.json`, `estimate_app`). DigitalOcean App Platform ilk kez fiyatlandı.
- Barındırma sayfasının incelemesinden: Fly.io'nun tek işlemcili daha ucuz boyu eksikti; sunucuda sistemin payı (0,5 GB) sayılmıyordu, bu yüzden sunucular olduğundan ucuz görünüyordu.
  Cloudflare'in işlemci süresi artık kendi payıyla hesaplanıyor (`cpu_ms_per_request`): satıcının 8 dolarlık örneği testte. Fly.io'nun 512 MB'lık makinesi artık her sayfada aynı: $3.70.
- Yaklaşan değişiklikler panelinin incelemesinden: MongoDB sayfasında panel, yeni fiyatların hesapta olmadığını söylüyordu, oysa vardı (`in_totals`). Biten kampanya artık yeni yayın
  beklemeden kayboluyor. SendGrid sorusundaki "both" yanlış iki boyu anlatıyordu. Supabase'in kayıt ücreti Supabase Auth sayfasında da görünüyor.
- Yaklaşan değişiklikler artık ilgili hizmetin ve karşılaştırmanın sayfasında da duruyor (`service_ids`, `AnnouncedChanges.astro`); ana sayfa sıradaki üç günü gösteriyor.
- `/email-pricing/`: aynı sayıda e-posta altı hizmette, gönderim hacmine ve hesaptaki kişi sayısına göre. Ücretsiz planlar, kayıt süresi, özel IP ve bir e-postanın nasıl sayıldığı da var
  (`web/src/lib/emailPrices.ts`). Twilio SendGrid ve Mailgun veriye eklendi, dört yeni karşılaştırma sayfası açıldı.
- E-posta sayfasının incelemesinden: Resend aşımı 1.000'lik bloklarla faturalıyor (`overage_email_step`); hizmet sayfalarındaki e-posta tablosu önce tek kişi için, ekip farkı altında.
- Amazon SES: ek dosya ücreti Essentials planında da var; eskiden yalnız à la carte için yazıyordu.
- `/postgres-pricing/` bağımsız incelemesinden: DigitalOcean'ın 16 ve 32 GB için daha ucuz olan Storage Optimized türü ve Premium Intel sunucuları eksikti. 4 GB sınırının henüz az hesapta
  olduğu, PlanetScale'in daha az işlemci verdiği ve Neon'un geri alma geçmişini ayrı faturaladığı artık yazıyor.
- `/postgres-pricing/`: aynı veritabanı altı Postgres hizmetinde (isteğe bağlı MongoDB Atlas ve Turso) bellek, veri, trafik ve ekip büyüklüğüne göre. Ayrıca yedek sunucuyla fiyat,
  Neon'un uyuduğu saatlere göre fiyatı ve gigabayt başına ek ücret. Kendi verisi yok (`web/src/lib/databasePrices.ts`).
- DigitalOcean Managed Postgres veride. Depolama plana dahil bir tabandan başlıyor, 10 GB'lık adımlarla satılıyor ve sunucu boyuna göre bir üst sınırı var: planlara `db_cap_gb` alanı eklendi.
  DigitalOcean yeni Standard veritabanlarını hesap hesap 4 GB belleğe indiriyor; büyükleri Advanced fiyatıyla yazıldı.
- `/auth-pricing/` bağımsız incelemesinden: Better Auth'un SOC2 raporu olmadığı hâlde ücretsiz görünüyordu, Cognito'nun varsayılan planı büyüme tablosunda yoktu.
- `/auth-pricing/`: aynı kullanıcı sayısı yedi giriş hizmetinde, ucuzdan pahalıya. MFA, SOC2 raporu, panel kullanıcısı ve bir gün gelip dönmeyenler seçilebiliyor.
  Kimin kullanıcı sayıldığını satıcı satıcı anlatıyor (Clerk ertesi gün dönmeyeni saymıyor). `web/src/lib/authPrices.ts`, kendi verisi yok; planlara `mfa_included` alanı eklendi.
- Amazon Cognito veride: AWS'in 950.000 kullanıcılık iki örneği testte. Yeni havuzlar Essentials ile başlıyor ve Lite'ın neredeyse üç katına geliyor. Üç karşılaştırma ve bir alternatif sayfası.
- Takvim sayfasının ikinci incelemesi: Gemini 3.7 Flash ve Google Cloud eklendi, MongoDB'nin bir ay süren artışı `until` alanıyla sonuna kadar "under way" görünüyor,
  biten kampanyalar "Offer ended" yazıyor, zam sorusu biten kampanyaları da sayıyor, UTC'nin batısında yılbaşı gecesi artık tutarlı.
- `/price-changes/`: duyurulmuş 29 fiyat değişikliği, biten kampanya ve kapanan ürün, artı kapanan modeller, tarihe göre. Eski ve yeni fiyat, kimi
  ilgilendirdiği ve ne yapılacağı yanında. Satıcıya göre süzülüyor ve takvime eklenebiliyor (`/calendar/all.ics` ve her satıcı için ayrı dosya).
  Sayfa her gün kendini yeniler: tarihi geçen kayıt, yeni yayın beklemeden "Just changed" altına iner.
  Verisi `data/coming_changes.json`; bir modelin `scheduled_price` tarihi bu listede yoksa denetim durduruyor.
- `scripts/scan-dates.mjs`: verideki bütün satıcı sayfalarını bir dakikada okuyup ileri tarihli cümleleri yazıyor. İlk çalışmada OpenAI'ın 1 Mart'ta
  iki katına çıkan Ultrafast fiyatını buldu.
- Bağımsız incelemeden: OpenAI'ın 11 modelinde istem sınırı eksikti. Sınır yalnız model sayfasının `.md` sürümünde yazıyor; HTML sayfasında yok.
  Gemini 4 her çağrının son 2.050 tokenini normal girdi fiyatından sayıyor, motor artık bunu biliyor (12 Ocak'tan sonra fark ediyor).
- `/corrections/`: yayında yanlış duran fiyat, limit ve şartlar, 50 düzeltme; eski değeri, yeni değeri ve düzeldiği günle. Kredi programlarının 19'u, hizmetlerin 15'i,
  LLM modellerinin 5'i. Liste git geçmişindeki kayıt farklarından çıkarıldı, `data/updates.json` içinde duruyor. RSS artık bunu yayınlıyor.
- `/about/`: siteyi kimin yürüttüğü, fiyatları yapay zekâ ajanlarının denetlediği, ajanların Claude kullandığı ve Anthropic modellerinin de listede olduğu.
- "Human-verified" ifadesi siteden, RSS'ten ve `llms.txt` içinden kalktı.
- E-posta uyarı formu kaldırıldı: arkasında gönderim yapan bir sistem yoktu. Yerini RSS aldı.
- Veri dosyası ve `llms-full.txt` son güncelleme olarak 20 Aralık yazıyordu; artık en yeni kontrol gününü yazıyor.
- İki dal birleşti ve birleşmiş hâli ayrıca incelendi. 49 düzeltme kaydının hepsi yayın geçmişiyle eşleşti. Eksik olan Cloudflare'in işlemci süresi
  ve Fly.io'nun başlangıç fiyatı eklendi.
- Düzeltmeler listesi artık yeni hesaplayıcıların kayıtlarını da kabul ediyor (`transcription:...` gibi, README'de yazıyor). Tazelik tablosu 117 yerine 345 kaydın hepsini sayıyor.
- `/about/` ve ana sayfa "her yayını bir kişi onaylıyor" diyordu; ajanların haftada iki yayına kadar kendilerinin yayınlayabildiği yazıldı.
- Anthropic programı bir yerde "waitlist", bir yerde "başvuru kapalı" görünüyordu; kaydın kendi metnine göre "paused" oldu.

- `/ai-agent-cost/`: bir ajan görevinin maliyeti. Her çağrı bütün konuşmayı yeniden gönderdiği için hesap çağrı çağrı yapılıyor; önbellek açık ve kapalı, 18 modelde.
  Hesap iki motorda da var (`estimate_agent`), kendi verisi yok, `data/models.json` fiyatlarını kullanıyor.
- 49 LLM kaydına kabul ettiği en uzun istem eklendi (`context_window_tokens`, `max_input_tokens`, `context_source_url`), hepsi satıcının model sayfasından. Fiyatlar yeniden denetlenmediği için `last_verified` değişmedi.
  Model sayfaları pencereyi gösteriyor, hesaplayıcılar sığmayan istemi model adıyla söylüyor; eskiden "kabul edip etmediğine bakın" yazıyordu.
- Önbellek kuralları da veride (`cache_rules`): en kısa istem, Gemini 4'ün kısa turlarda yeniden faturaladığı 2.050 token ve DeepSeek'in yanıtları da saklaması.
  Bağımsız inceleme olmadan destek örneğinde Gemini 4 yarı fiyatına görünüyordu. Önbellekli bir hesap yazılırken satıcının önbellek sayfası baştan sona okunur.
- `/search-api-pricing/`: web araması satan 17 satıcının fiyatı. Kodun çağırdığı 17 ürün ve modelin içindeki 7 araç aynı arama sayısıyla sıralanıyor;
  ücretsiz haklar, bir aramanın ne döndürdüğü ve sonuçları okuyan modelin token maliyeti ayrı tablolarda. Google'ın Custom Search JSON API'si
  1 Ocak'ta kapandığı için oradan taşınanlara ayrı bir bölüm var.

**Öğrenilen:**
- Denetim bulduğu yanlışı kayıtta düzeltip yalnızca iç kayda yazıyordu; ziyaretçi eski değeri gördüğünü öğrenemiyordu. Düzeltme artık aynı commit'te
  `data/updates.json` içine de giriyor.
- Düzeltme listesinin ilk hâli de eksikti: bağımsız denetim Turso depolaması, Clerk'in 100 bin üstü oranı ve kredi şartları gibi atlananları buldu.
  Böyle bir liste hafızadan ya da özetten değil, kayıtların bütün alanları karşılaştırılarak çıkarılır.
- Bağımsız inceleme iki yanlış cümle buldu: kapanan dava sürüyor gibi yazılmıştı ve Microsoft'un yeni arama API'si (Web IQ) atlanmıştı. Bir ürünün kapandığını yazarken satıcının yerine ne sunduğuna da bakılır.
- Arama API'lerinde liste fiyatı yanıltıyor: paket süresi, aylık ücretsiz kredi ve arama başına kredi sayısı sırayı değiştiriyor. Asıl gider çoğu zaman arama değil, sonucu okuyan model.
- İki dalı çakışmasız birleştirmek yetmiyor: bir dalın saydığı şey (kayıt sayısı, izin verilen kayıt türleri) öteki dalın eklediğiyle eskimişti.

## Vardiya arası: 25 Aralık 2026 (1 Ocak sürümüne girecek)

- Fiyat verisi CC BY 4.0 ile lisanslandı (sahibinin kararı): kaynak ve bağlantı göstererek herkes kullanabilir. Google'ın veri kümesi işaretlemesinde istediği `license` alanı,
  JSON dosyası, `llms.txt`, metodoloji sayfası ve `data/LICENSE.md` aynı koşulu söylüyor. Yayın denetimi lisanssız veri kümesi işaretlemesini artık geçirmiyor.
- `/side-projects/`: "bir yan proje daha açsam ayda ne eklenir?" 7 veritabanı ve 9 barındırma için, satıcının kendi kuralından: kim hesap başına, kim proje başına ücret alıyor.
  Kurallar `data/project_rules.json` içinde, hesap iki motorda (`estimate_projects`). Servis sayfalarında da kısa hâli var. Hepsini tek veritabanında toplamanın fiyatı da görünüyor.
- `/github-copilot-credits/`: Copilot'un bir sentlik kredileri 28 modelde ne kadar iş görür, hangi plan hangi kullanımda ucuz, bir kod incelemesi ne tutar. Hepsi GitHub'ın kendi tablolarından
  (`data/copilot.json`), hesap iki motorda (`estimate_copilot`). Çapraz doğrulama: fiyatını izlediğimiz modellerin biri dışında hepsi Copilot'ta satıcının API fiyatıyla aynı çıktı.
- `/log-pricing/`: kayıt (log) ve hata izleme faturası. 8 barındırma ve veritabanı satıcısının kayıt için ücret alıp almadığı, Sentry ve PostHog'un kayıt ve hata başına ne kestiği,
  nasıl az ödeneceği. Rakamlar `data/log_costs.json` içinde, hesap iki motorda (`estimate_logs`); Cloudflare'in ve Supabase'in kendi fatura örnekleri teste yazıldı.
- Gözden geçirme on hata buldu, hepsi satıcı metninde doğrulanıp düzeltildi. En önemlisi: proje hesabı bütün projeleri tek plana koyuyordu. Oysa Render, Heroku ve Supabase'de ücretsiz ve ücretli
  plan yan yana durabiliyor; Hetzner ve DigitalOcean'da da farklı boyda sunucular birlikte alınabiliyor. "Bir proje daha" artık 91 dolar değil 7 dolar gösteriyor.
  Ders: "uyan en ucuz plan" sorusunda önce planların karıştırılıp karıştırılamadığına bak ve artış sütununu kaba kuvvet hesabıyla karşılaştır.
- İkinci gözden geçirme kayıt fiyatlarının hepsini doğru buldu, bir yan proje fiyatını ve altı cümleyi düzelttirdi: Render'da para kazanan bir uygulama varken öbürleri ücretsiz kalabiliyor;
  Supabase Pro'da harcama sınırı açık gelir ve o durumda aşım faturalanmaz. Ders: "2027'den önce değil" gibi, yayın gününde eskiyecek ifade yazma; "henüz değil" ve kontrol tarihi yeter.
- `/llm/shutdown-dates/`: GPT-4o, GPT-4o mini, GPT-4.1 ve GPT-4.1 mini 14 Ocak 2027'de kapanıyor. Sayfa kapanan 9 modelin tarihini, önerilen modeli ve faturanın ne olacağını hesaplıyor; konuşma ve görüntü modelleri ayrı tabloda.
  Asıl bulgu: önerilen GPT-6 Luna token başına ucuz ama yanıttan önce düşünüyor ve bunu çıktı olarak faturalıyor. Örnek sohbet robotunda istek başına 232 düşünme tokenından sonra GPT-4o mini'den pahalı.
  Sekiz model kendi sayfasını aldı (31 eski model). Tarihler `older_models.json` içindeki `shutdown` alanında, fiyatı izlenmeyenler `closing_models.json` dosyasında.
- `/github-actions-pricing/`: GitHub ücretsiz kullanımı artık dakika değil dolar olarak veriyor. Sayfa iş sayısı, süre ve makineden faturalanan dakikayı hesaplıyor, her işi tam dakikaya yuvarlıyor ve neyin faturayı düşüreceğini gösteriyor.
  Fiyatlar `data/github_actions.json` içinde (35 makine, 4 plan), GitHub'ın kendi tablosundan betikle alındı.
- `/speech-to-text-pricing/`: whisper-1 26 Şubat 2027'de kapanıyor, satıcılar dakika, saat, token ve Neuron olarak ayrı ayrı fiyat veriyor. Sayfa 12 satıcının 41 modelini saat başına tek tabloya koyuyor
  (`data/transcription.json`, hesap `estimate_transcription`) ve istenen özelliğe göre eliyor. Asıl bulgu: OpenAI'nin önerdiği gpt-transcribe whisper-1'den %25 ucuz, ama kelime zamanı, hazır altyazı ve çeviri vermiyor.
  Satıcı sayfalarında iki tuzak vardı: Speechmatics önce sesin eğitimde kullanılmasına izin verenlerin fiyatını gösteriyor, AssemblyAI canlı seste bağlantının açık kaldığı süreyi faturalıyor.
- Dördüncü gözden geçirme de yanlış fiyat bulmadı, altı düzeltme yaptırdı: whisper-1 ve Groq çeviride kelime zamanı vermiyor, Speechmatics'in çevirebilen iki ucuz modeli eksikti.
  Ders: iki özelliği ayrı ayrı doğrulamak yetmiyor, ikisinin birlikte verilip verilmediğini de oku.
- `/text-to-speech-pricing/`: OpenAI 6 Ocak'ta tts-1, tts-1-hd ve gpt-4o-mini-tts'i kapatıyor, önerdiği gpt-realtime-2.1-mini ise aynı uç noktada çalışmıyor ve aynı metin için yaklaşık iki kat tutuyor.
  Sayfa 12 satıcının 26 modelini milyon karakter başına tek tabloya koyuyor (`data/text_to_speech.json`, hesap `estimate_speech`) ve tts-1 ile aynı isteği kabul eden iki satıcıyı gösteriyor.
  Sese göre faturalayan modellerin fiyatı konuşma hızına bağlı; hız hesapta değiştirilebiliyor. Amazon'un kendi örnekleri teste yazıldı.
- Beşinci gözden geçirme 26 fiyatın hepsini doğru buldu, öğütleri düzelttirdi: Groq'un modeli önizleme ve üretim için değil, AssemblyAI dil gönderilmezse metni İngilizce okuyor, AssemblyAI'ın çevirisinde kelime zamanı yok.
  Hesaplayıcılar artık bir model kapandıktan sonra açılan eski sayfada da onu göstermiyor. Ders: "şuraya geç" demeden önce o modelin satıcıda önizleme sayılıp sayılmadığına bak.
- `/image-generation-pricing/`: 7 satıcının görsel modelleri (46 fiyat, `data/image_generation.json`, hesap `estimate_images`), görsel başına ve aylık, 1K, 2K ve 4K için. gpt-image-2 10 Şubat'ta kapanıyor; yerine geçen GPT-Image-2.6'da "low" ayarı 4,2 kat pahalı, "high" yüzde 75 ucuz. Bunu başka sayfada görmedik.
  OpenAI'ın tablosunda olmayan boylar kendi hesaplayıcısının kuralıyla hesaplanıyor (kılavuz sayfasındaki betik). Tablodaki 13 fiyatın hepsi bu kuralla birebir çıkıyor.
- Yedinci gözden geçirme fiyatları doğru buldu, on düzeltme yaptırdı: FLUX 3.1 için 4096 × 4096'nın fiyatı 3840 × 2160 diye gösteriliyordu, bir modelin özelliği bütün Google modelleri için yazılmıştı.
  Ders: satıcının "4K" adını değil, kaç piksele o fiyatı verdiğini oku.
- `/embedding-pricing/` ve `/vector-database-pricing/`: metni vektöre çevirmenin (17 model, `data/embeddings.json`, hesap `estimate_embeddings`) ve vektörleri saklayıp aramanın (6 satıcı, `data/vector_stores.json`, hesap `estimate_vectors`) aylık fiyatı.
  Satıcıların her biri başka bir şeyi sayıyor (GB, sayı, okuma birimi, istek, sunucu); sayfa hepsini aynı koleksiyon için tek fiyata çeviriyor. Aynı milyon vektör ayda 2 dolar da tutuyor 425 dolar da.
  Amazon'un ve Cloudflare'in kendi örnekleri teste yazıldı. Amazon'un ikinci örneğinde son kalem 11 sent farklı yuvarlanmış.
- Sekizinci gözden geçirme birim fiyatların hepsini doğru buldu, on iki düzeltme yaptırdı: Pinecone Builder'a bir milyon vektör ancak iki ayda yükleniyor, Upstash'in 1 GB sınırı yalnızca metin için,
  Amazon'da süzülmeyen metin aramada faturalanmıyor, sınırı belli olmayan bir model uzun metinler için öneriliyordu. Ders: bir planın aylık fiyatını yazmadan önce o veriyi oraya yüklemenin ne kadar sürdüğüne bak;
  bir sınırı kaydederken neyi saydığını satıcının tanımından oku.
- `/sandbox-pricing/`: yapay zekâ ajanlarının kod çalıştırdığı geçici makinelerin aylık fiyatı, 10 satıcının 12 ürününde (`data/sandboxes.json`, hesap `estimate_sandbox`). Ajan çoğu zaman modeli bekliyor; sayfa kimin
  beklerken de bütün makineyi faturaladığını, kimin yalnız çalışan işlemciyi saydığını, unutulan makinenin ne zaman kapandığını ve ücretsiz planların kaç saat ettiğini gösteriyor. Aynı iş 0 ile 27,60 dolar arasında.
  Satıcıların kendi örnekleri teste yazıldı. Ders: "etkin CPU saati" bir satıcıda çekirdek başına, başkasında makine başına olabilir; tanımı satıcının örnek hesabından çıkar.
- Dokuzuncu gözden geçirme birim fiyatların hepsini doğru buldu, sınırlarda eksik yakaladı: DigitalOcean'ın 4 vCPU'luk boyu yalnız sınırlar sayfasındaydı ve sayfa "yok" diyordu, Cloudflare'in kapanma kuralı
  eski sürümün belgesinden alınmıştı. Ders: "yok" demeden önce satıcının bütün sayfalarına bak; belgenin başında "eski sürüm" notu var mı oku.
- `/calculators/`: 20 hesaplayıcının hepsi, her birinin kısa cevabıyla tek sayfada. Menüde yeri var. Eskiden bu sayfalara menüden gidilemiyordu, ana sayfada da telefonda 6.500 piksel aşağıdaydılar.
  Menü, ana sayfa, alt bilgi ve site haritası artık aynı listeyi okuyor (`web/src/lib/calculators.ts`): yeni hesaplayıcı oraya ve `shareCards.ts` dosyasına eklenince her yerde çıkıyor.
- Altıncı gözden geçirme de yanlış fiyat bulmadı, beş metni düzelttirdi: önizleme modelleri her yerde "preview" diye geçiyor (`preview` alanı), doğrulanamayan özelliğe "yok" denmiyor, özet kartları neyi dışarıda bıraktığını söylüyor.
  Ders: bir listeyi kısaltan her özet, kaç satıcıdan kaçını gösterdiğini yazmalı.
- Hesaplayıcılar yalnız kendi verisini indiriyor (`virtual:data/<parça>`, `astro.config.mjs`). Önceden her sayfa bütün veri kümesini alıyordu ve her yeni sayfa öbürlerini de ağırlaştırıyordu:
  çoğu sayfada betik 65 kB'den 14-19 kB'ye indi. Yayın denetimi sayfa başına 55 kB'yi geçirmiyor. Ders: yeni sayfa eklerken eski sayfaların ağırlığına da bak.
- İki yeni girişim kredisi programı: Deepgram for Startups ($100.000 yazıyor, kendi başına başvuran $1.000 ile başlıyor) ve AssemblyAI ($1.500 × 12 ay, tutar yalnız faturalama belgesinde).
- Üçüncü gözden geçirme yanlış fiyat bulmadı, Actions sayfasında altı düzeltme yaptırdı. En önemlisi: "8 çekirdekte 2,7 dakikada bitmeli" öğüdü sayfanın kendi anlattığı tam dakikaya yuvarlamayı unutuyordu, doğrusu 2 dakika.
  Ders: bir kuralı anlatan sayfada her öğüdü o kuralla yeniden hesapla.
- Cloudflare Email Service eklendi (27 servis) ve iki karşılaştırma sayfası: 1.000 e-posta 0,35 dolar, 5 dolarlık Workers Paid planının içinde. Uygulama zaten o plandaysa hesap planı bir kez sayıyor.
  Gönderim beta ve Cloudflare'in SOC 2 kapsam listesinde adı yok; ikisi de kayıtta yazıyor.
- Duyuru izleyicisi yalnızca son 45 günün fiyat, plan ve kapanma haberlerini bildiriyor. Eskiden "limit" gibi tek kelimelere bakıp yıllar öncesinin yazılarını döküyordu; gerçek haberler arada kayboluyordu.
  Cloudflare'in 10 MB'ı aşan duyuru dosyası da sessizce atlanıyormuş, artık okunuyor. Ders: izleyicinin okuyamadığı kaynak hata olarak görünmeli.
- Seçim kutuları adreste artık sıra numarası yerine ad taşıyabiliyor (`data-name`); liste değişince eski bağlantı başka bir seçeneğe kaymıyor.
- Turso'yu Supabase satın alıyor (2 Ekim 2026, Turso'nun blogu). Kayda ve karşılaştırma sayfasına yazıldı. Ders: satıcı değişikliklerini yalnızca fiyat sayfasından izlemek yetmiyor.

## Vardiya: 25 Aralık 2026 (aynı gün yayınlandı)

Haftalık iki yayın hakkı 24 Aralık'ta dolmuştu; sahibi bu sürüme bir defalık onay verdi. Sınır sonrası için aynen geçerli.

**Üretilen:**
- `/spending-limits/`: "kullanımım patlarsa bu satıcı bütçemde durur mu, faturayı mı gönderir?" 26 şirketin 31 hizmeti için cevap, kendi belgelerinden:
  neyin durduğu, neyin faturalanmaya devam ettiği, gecikme, nereden ayarlandığı. 12'si canlı hizmeti bir sınırda ya da bakiye bitince durduruyor.
  Kayıtlar `data/spend_limits.json` içinde; servis ve LLM satıcı sayfalarında da aynı cevap kısa hâliyle duruyor.
- Ana sayfa ve `/credits/` rakamlarını tarayıcıda kod çalışmadan da gösteriyor. Önceden arama motorları ve yapay zeka tarayıcıları orada 0 dolar ve boş liste okuyordu.
- Her sayfanın kendi rakamlarıyla paylaşım görseli var (`/og/`). Eski tek görsel hâlâ 17 servis yazıyordu; adresi yeni ana sayfa görseline yönleniyor.
- Claude Opus 4.6, Sonnet 4.6 ve Haiku 4.5: Anthropic yeni modellerin aynı metni yaklaşık %30 fazla token saydığını yazıyor. Yeni modelin faturası artık bunu içeriyor;
  Opus 5.6, Opus 4.6'dan dört örneğin üçünde ucuz değil, pahalı çıkıyor.
- Yayın denetimi üç yeni hatayı yakalıyor: kod çalışmadan boş kalan bölüm, yer tutucu rakam, sayfasında olmayan tutarı gösteren paylaşım görseli.

- `/heroku-migration/`: ziyaretçi dyno sayısını ve Heroku Postgres planını giriyor, aynı bellek ve veritabanının Fly.io, Railway, Render, DigitalOcean ve Hetzner'de ne tuttuğunu görüyor.
  Yanında Heroku ve Heroku Postgres kayıtları (26 servis), iki alternatif sayfası ve beş karşılaştırma. Alternatif sayfaları artık sürekli çalışan sunucular arasındaki en ucuzu da söylüyor.
- `/payment-fees/`: Lemon Squeezy 31 Mart 2027'de kapanıyor. Ziyaretçi satış sayısını, fiyatını, yabancı kart ve abonelik payını giriyor; Stripe Managed Payments, Paddle, Polar,
  Creem, Dodo Payments ve yalın Stripe'ın ay sonunda ne kestiğini, listede yazmayan ek ücretlerle birlikte görüyor. Kimin kayıtlı kartları taşıyabildiği de yazıyor. Kayıtlar `data/payments/` içinde.

**Fiyatlar:** Yedi kayıt satıcı sayfasında doğrulandı, değişen fiyat yok. Hetzner uyarısı yanlış alarmdı: kayıt başka sayfaya geçince iki farklı sayfa karşılaştırılmıştı.
İzleyici artık adres değişince baştan başlıyor, yer değiştiren satırı değişiklik saymıyor ve beş LLM fiyat sayfasına da bakıyor.
Aynı tutar bir sayfada birkaç kez geçse bile değişen fiyatı görüyor; ilk hâli bunu kaçırıyordu, gözden geçirme yakaladı.

**Öğrenilen:**
- Yayın sınırı dolu diye bekleyen iş, canlıdaki yanlış bilgiyi de bekletiyor. Bekleyen sürüm yanlış bir kaydı düzeltiyorsa sahibine hemen sorulmalı.
- İş listesindeki Heroku notu eskimişti: şirket 4 Aralık'ta duyurusunu güncelledi, yeni müşteri almaya ve ürünü geliştirmeye devam ettiğini yazıyor. Bir işe başlarken gerekçesi de kaynağından yeniden okunmalı.
- Ödeme servislerinde başlıktaki oran tek başına yanıltıyor: Stripe Managed Payments'ın %3,5'i normal kart ücretinin üstüne ekleniyor ve yurt dışı kartlı abonelikte toplam %8,6'ya çıkıyor.
- Bir hesaplayıcı girilen düzenin mümkün olmadığını söylüyorsa onunla fark da göstermemeli. Heroku sayfasındaki bu hatayı gözden geçirme buldu.
- Aynı satıcının iki modeli bile aynı metni farklı sayıda token sayabiliyor. Eski ve yeni model karşılaştırılırken önce satıcının token notu okunmalı.
- LLM satıcılarında ön ödeme de bir sınırdır: bakiye bitince istekler durur, otomatik yükleme açıksa durmaz. Harcama sınırı yazılırken ikisi birlikte sorulmalı.
- Bir satıcının belgesi "sınır" derken çoğu zaman yalnızca bazı ürünleri kastediyor. Kayda cümleyi değil, neyi kapsamadığını da yazmak gerekiyor.

## Vardiya arası: 24 Aralık 2026 (25 Aralık'ta yayınlandı)

**Üretilen:**
- Railway ve Fly.io'da plan ücreti artık trafik ve işlem gücünün ilk dolarlarını birlikte karşılıyor.
- Toplu iş (batch) fiyatları: hesaplayıcıda seçenek, model ve karşılaştırma sayfalarında satır. DeepSeek yayınlamıyor.
- Veritabanı sunucu belleği seçimi (1-32 GB) ve karşılaştırma sayfalarında boyut tablosu.
- `/bandwidth/`: aynı trafiğin sekiz barındırıcıdaki aylık fiyatı.
- Beş yeni hizmet: Render, Auth0, WorkOS AuthKit, Firebase Authentication, PlanetScale Postgres. Dokuz yeni karşılaştırma ve dört alternatif sayfası.
  PlanetScale 8 GB bellekli tek sunucuyu 50 dolara veriyor; aynı boyut Supabase'de 125, Neon'da 155 dolar.
- Vercel ve Netlify'da istek ve fonksiyon ücreti hesaba girdi. İkisi de Cloudflare gibi kullanıcı başına ayda 100 istekle sayılıyor;
  bir istekteki işlem gücü satıcının kendi oranından geliyor (Vercel Hobby kotası, Netlify hesaplayıcısının açılış değerleri).
  Vercel Pro 1 milyon istek içeriyor: 3 kişilik, 25.000 kullanıcılı ekip 60 değil 80 dolar ödüyor. 1 TB üstü için yazdığımız
  GB başına 0,15 dolar yanlıştı; sabit CDN paketinde bir üst pakete geçiliyor, GB fiyatı yalnızca kullandıkça öde seçeneğinde var.
- DigitalOcean Droplets eklendi (23 servis): 1 GB için 6 dolardan 32 GB için 168 dolara. Üç karşılaştırma ve bir alternatifler sayfası geldi;
  Hetzner karşılaştırmasında sunucu boyuna göre fiyat tablosu var. Kendi sunucunu yönettiğin iki seçenek aynı kuralla ölçülüyor:
  sisteme 0,5 GB, her 10.000 kullanıcıya 0,5 GB bellek. Hetzner'de 8 GB'lık sunucu 500.000 kullanıcıya yeterli sayılıyordu, artık 150.000;
  üstüne 16, 24 ve 32 GB'lık sunucular eklendi.
- Render Postgres eklendi (24 servis): 256 MB için 6 dolar, 1 GB için 19 dolar, depolama GB başına 0,30 dolar. Uygulama da Render'daysa
  25 dolarlık ekip ücreti ve aradaki trafik bir kez sayılıyor. Tasarruf önerileri artık sırayla hesaplanıyor: her öneri bir öncekinin
  bıraktığı yığın üzerinden fiyatlanıyor, "Apply cheaper swaps" sonrası toplam söz verilen toplamla aynı çıkıyor. Parite denetimi formül metnini de karşılaştırıyor.
- Fiyatlar CSV olarak indirilebiliyor: `/data/llm-prices.csv` ve `/data/service-plans.csv`. Kendi kullanım tahminimizi içeren plan fiyatları `price_is_estimate` sütununda işaretli.
- `/sso-pricing/`: iş müşterileri kendi kimlik sağlayıcısıyla (SAML) giriş yapmak isteyince altı kimlik servisinin aylık faturası, kendi sayılarınla.
  20 kişilik 10 müşteri için Firebase 2,25, Supabase 27,25, Clerk 700, Auth0 850, WorkOS 1.250 dolar. Fiyatlar satıcıların kendi sayfalarından;
  hesap WorkOS'un, Clerk'in, Supabase'in ve Google'ın yayınladığı örneklerle aynı sonucu veriyor (testlerde).
- `/storage-pricing/`: dosya saklama ve indirme faturası, on bir serviste (Amazon S3, Backblaze B2, bunny.net, Cloudflare R2, DigitalOcean Spaces,
  Google Cloud Storage, Hetzner, Supabase, Tigris, Vercel Blob, Wasabi).
  100 GB saklayıp 500 GB indiren biri R2'de 1,67, Backblaze'de 2,63, Spaces'te 5, S3'te 39,20, Google'da 50,76 dolar ödüyor; farkı trafik yaratıyor.
  Amazon'un kendi CDN'i (CloudFront) öne konunca S3 faturası 2,92 dolara iniyor, bu yüzden ayrı satırda duruyor. Kayıtlar `data/storage/` içinde.
  İndirmesi olmayan 5 TB yedek için en ucuzu 34,68 dolarla Backblaze. Wasabi, sakladığından çok indirene uygun değil diye gösteriliyor, çünkü kendi kuralı öyle.
  Hesap Cloudflare'in, Google'ın, Supabase'in, Vercel'in, Wasabi'nin ve bunny.net'in yayınladığı örnek faturalarla aynı sonucu veriyor (testlerde).
  Fiyat denetimi on bir kaydı satıcı sayfalarıyla karşılaştırdı: Wasabi terabaytı 1.024 GB sayıyor (düzeltildi), CloudFront'un ücretsiz 1 TB'ı ilk 10 TB'ın içinde (düzeltildi),
  Vercel'in sabit CDN paketleri dosya barındırmaya kapalı (kullandıkça öde fiyatına geçildi), Hetzner büyük kitleye doğrudan dosya sunmayı önermiyor (sayfada yazıyor).
- Dokuz depolama karşılaştırması (`/storage-pricing/amazon-s3-vs-cloudflare-r2/` gibi): dört kullanım, on altı boyut, birim fiyatlar ve
  indirme arttıkça hangisinin ne zaman ucuzladığı. Metinler kayıtlardan üretiliyor. S3 için doğrudan ve CloudFront üzerinden sunmanın ucuz olanı sayılıyor.
  Örnek: 1 TB saklarken Backblaze ayda yaklaşık 4,2 TB indirmeye kadar R2'den ucuz.
  Bağımsız denetimde rakamlar doğru, bazı üretilen cümleler yanlış çıktı ve düzeltildi: S3 yalnızca CloudFront ile kazanıyorsa bunu yazıyor,
  Wasabi'nin kuralına uymayan kullanımlar fiyat karşılaştırması sayılmıyor, bunny.net 50 TB üstünde fiyatlanmıyor (satış ekibine yönlendiriyor).
- Her hizmet sayfasında kendi hesaplayıcısı var: kullanım yazılınca o hizmetin faturası, formülü ve aynı kullanımın türündeki öteki hizmetlerde fiyatı çıkıyor.
  Altında 1.000'den 200.000 kullanıcıya kadar maliyet tablosu ve "100.000 kullanıcı için ne kadar?" sorusunun cevabı duruyor.
  Karşılaştırma ve alternatif sayfalarındaki ana düğme buraya götürüyor.
  Bağımsız denetimde fiyatlar doğru çıktı; düzeltilenler: hizmetten hizmete geçince girilen istek sayısı ve sunucu belleği kayboluyordu,
  planın dışarıda bıraktığı masraflar (Firebase'de SMS, Railway'de uyuyan servis) fiyatın yanında yazmıyordu, GitHub Pages cevabı sınırın trafikten geldiğini söylemiyordu,
  yarım sentler bazen aşağı yuvarlanıyordu.
- 18 model sayfasının her birinde de hesaplayıcı var: günlük çağrı ve token sayısı yazılınca o modelin aylık faturası, 1.000 istek başına fiyatı ve
  öteki 17 modelle farkı çıkıyor. Modelden modele geçince girilen sayılar korunuyor. `/llm/` ile aynı kodu kullanıyor.
  Bağımsız denetimde fiyatlar doğru çıktı (18 model, 16 kullanım). Düzeltilenler: formül toplu iş fiyatını yuvarlayarak yazıyordu (0,375 yerine 0,38),
  sayı kutusu düzeltilirken basılan bağlantı ilk tıklamada açılmıyordu, geri tuşundan sonra adres ile sayılar farklı kalıyordu,
  12 Ocak'ta başlayan önbelleğe yazma ücreti o günden sonra hesaplayıcıda görünmeyecekti.
- `/llm/claude/`, `/llm/openai/`, `/llm/gemini/` ve `/llm/deepseek/`: "Claude API pricing" gibi üretici adıyla arayanlar için birer hesaplayıcı.
  Aynı kullanımın o üreticinin her modelinde ve öteki üreticilerin en ucuz modelinde aylık fiyatı, bütün token fiyatları (önbelleğe yazma, toplu iş, uzun metin, yoğun olmayan saat)
  ve altı sorunun cevabı. Satıcıların kendi sayfaları yalnızca token başına fiyat veriyor. Dört sayfaya her sayfanın altından bağlantı var.
- Satıcıların hâlâ sunduğu 23 eski model (Claude Haiku 4.5, Opus 4.6-5.5, GPT-5.2-6.1, Gemini 3.6 Flash ve diğerleri) için birer sayfa: faturası ve
  aynı kullanımın yeni modelde ne tutacağı. Örnek: destek botu Haiku 4.5'te ayda 69,75, Haiku 5.5'te 6,98 dolar. Üretici sayfalarında da eski-yeni tablosu var.
  Kayıtlar `data/older_models.json` içinde; sıralamalara ve simülatöre girmiyorlar.
  Bağımsız denetimde fiyatlar doğru çıktı, üretici sayfalarındaki bazı cümleler eski modelleri unutuyordu (en ucuz Gemini aslında eski 3.1 Flash-Lite). Düzeltildi.
  **Ders:** Bir sayfaya yeni bir kayıt grubu eklenince "hepsi", "en ucuz" ve "burada listelenen" diyen her cümle yeniden okunur.
- Üretici sayfalarının denetiminde fiyatlar doğru çıktı. Düzeltilenler: model sayfasındaki üretici kartı girilen sayıları taşımıyordu, `llms.txt` DeepSeek ve Gemini'de
  olmayan fiyatlardan söz ediyordu, DeepSeek cevaplarında yoğun saat fiyatı olduğu yazmıyordu, OpenAI fiyat aralığı uzun metin fiyatını dışarıda bırakıyordu.
  Gemini'de toplu işlerde önbelleğe yazma ücreti olmadığı artık hesaba katılıyor; düşünme token'larının çıktı sayıldığı hesaplayıcıda yazıyor.
- Telefonda sağa taşan tablolar (yaklaşık 65 sayfa) kart görünümüne geçti; her hücre sütun adını kendi taşıyor. Etiketsiz hücre kalırsa `check-site.mjs` yayını durduruyor.
- `/free-tiers/` sayfasında ücretsiz dosya saklama tablosu, her sayfanın altında trafik, depolama ve SSO sayfalarına bağlantı var.
- Hesaplayıcıda kullanıcı başına aylık istek sayısı ayarlanabiliyor (varsayılan 100). Vercel, Netlify ve Cloudflare fiyatı buna göre değişiyor, formülde kullanıcı yerine istek sayısı yazıyor.
- Tasarruf önerileri yeniden yazıldı: ayda en az 1 dolar, veritabanı motoru değişiyorsa en az 5 dolar kazandırmayan değişiklik önerilmiyor.
  Ücret paylaşan hizmetler (Render ile Render Postgres, Supabase ile Supabase Auth) birlikte de deneniyor ve tek bir ortak tasarruf yazılıyor.
  Motor değişikliği gerekiyorsa sorguların yeniden yazılacağı söyleniyor; başka bir motora geçmek daha çok kazandırıyorsa o da ayrıca yazıyor. Elle seçilmiş alternatif artık öncelikli değil; en çok kazandıran öneriliyor.
  4.000 rastgele yığında iki hesap motoru aynı sonucu verdi, söz verilen toplam hepsinde tuttu.
- İkinci denetim: SSO rakamlarının hepsi satıcı sayfalarıyla aynı çıktı. "Auth0'da SCIM her planda var" cümlesi yanlıştı (ücretli tüketici planlarında yok),
  Firebase'in ücretsiz planda günde 2 SSO kullanıcısı sınırı ve Supabase'in harcama sınırı nota eklendi.
- Üçüncü denetim (SSO sayfası ve öneriler): SSO fiyatları bağımsız hesapla aynı çıktı. Öneri kutusundaki iki yanlış cümle düzeltildi, ücret paylaşan
  üç hizmet birden deneniyor, kutuya üst sınırdan büyük sayı yazılınca sonuç hemen güncelleniyor.
- Bağımsız denetim (sürüm ve fiyat) yayından önce yapıldı, bulunanlar düzeltildi:
  sunucu boyutu seçiliyken Turso artık tasarruf olarak önerilmiyor; "sonraki plan" ücretsiz kotayı aşınca gerçekten geçilen plan
  (Auth0 için 35 değil 2.100 dolar); Auth0 40.000 ve 50.000 kullanıcı fiyatları auth0.com/pricing.md sayfasından eklendi;
  WorkOS bağlantı ücreti "ilk 15 için 125 dolar" oldu; ana sayfadaki kredi seçenekleri kayıtlardan üretiliyor;
  karşılaştırma ve bant genişliği tabloları telefonda yana kaydırmadan sığıyor.
  Auth0'ın kademe fiyatları satıcının kendi hesaplayıcısı tarayıcıda çalıştırılarak okundu.
- İkinci bağımsız denetim (Vercel, Netlify, DigitalOcean ve veritabanı değişiklikleri): dokuz kayıtta yanlış fiyat çıkmadı, hesapta ve metinde şunlar düzeltildi:
  Netlify ek krediyi bölünmüş değil bütün paket olarak satıyor (3 kişilik ekip 38 değil 40, 1 TB 126,47 değil 133 dolar);
  öneri önce aynı veritabanı motorunu seçiyor (PlanetScale kullanan birine MongoDB öneriliyordu); uyarılar plan değişikliğinin gerçek nedenini
  söylüyor (istek mi trafik mi); Cloudflare'de istek başına 7 ms işlemci süresi hesaba girdi; PlanetScale'in 15 dolarlık yedekli planı eklendi.
- Kayıtlara "yalnızca deneme" alanı: Render ücretsiz sunucuların üretimde kullanılmamasını istiyor, ticari projeye önerilmiyor.

**Kredi programları denetimi:** 20 programın 19'u satıcının kendi sayfasında okundu, 19 kayıtta da düzeltme gerekti.
- Neon'un üst sınırı 200.000 dolar (Databricks ile ortak) ve yatırımsız kurucuya 1.000 dolar veriyor; kayıt "yatırımcı şart" diyordu.
- Anthropic'te 25.000 dolarlık tutar sayfada yok; kabuller kapalı, ortak yatırımcı yoluyla 100.000 dolara kadar.
- Google Scale yapay zekâ girişimlerinde 350.000 dolara çıkıyor. MongoDB'nin 500 doları 6 ay geçerli, kodu 30 günde siliniyor.
- AWS kredileri paketine göre 1-2 yıl geçerli. Cloudflare'in R2 sınırı kademeye göre değişiyor.
- Supabase'in kredi programını anlatan bir sayfası yok; kayıt "unconfirmed" oldu ve tutarı silindi.
- OpenAI ve DigitalOcean sayfalarında tutar yok; 2.500 ve 100.000 dolarlık başlıklar silindi.
- Sentry'nin 5.000 doları yatırımsız kurucuya da açık (kayıt 500 diyordu). PostHog kredisi yapay zekâ araçlarını kapsamıyor.
- Notion 10 kişiden küçük ekibe yalnızca 1 ay veriyor; 600 dolarlık değer kişi başı 20 dolara indi.
- GitHub kaydı artık yalnızca öğrenci paketi; değeri paketteki dört kredinin toplamı (487 dolar).
- Scaleway sayfası otomatik okumayı reddediyor (403), kaydı değişmedi.
- Kayıtlar artık "satıcı belirtmiyor" diyebiliyor. Eskiden bilinmeyen şartlar "gerekli" diye yazılıydı.

**Ders:** Bir şartın satıcı sayfasında geçmemesi, şartın olduğu ya da olmadığı anlamına gelmez; kayıt bunu ayrıca söyler.

## Vardiya arası: 24 Aralık 2026, fiyat denetimi (aynı gün yayınlandı)

17 hizmet ve bütün LLM modelleri satıcıların kendi sayfalarıyla karşılaştırıldı.

**Yanlış çıkan ve düzeltilenler:**
- Turso Pro ayda 99 değil 499 dolar; ekip hesabı Scaler'dan (29 dolar) başlıyor.
- Clerk'te SOC2 raporu ve dördüncü panel kullanıcısı 300 dolarlık Business planı istiyor, 25 dolarlık Pro yetmiyor.
- Fly.io'nun ücretsiz planı geri gelmiş; dördüncü kullanıcı 250 dolarlık Team planına geçiriyor.
- Hetzner'in ucuz CX sunucuları satışta değil; sipariş edilebilen CPX serisi (6,59 dolardan) fiyatlanıyor.
- Netlify'da SOC2 yalnızca Enterprise'da; dört yeni Pro kredi kademesi eklendi, bozuk haber akışı adresi düzeltildi.
- Postmark'ın 18 ücretli planı ve kullanıcı sınırları, Resend'in üç büyük planı, Amazon SES'in ucuz tarifesi eklendi.
- Neon ve MongoDB Atlas'ta kaynağı olmayan tahmini ücretler kaldırıldı; Neon kendi örnek uygulamalarına dayanıyor.
- Cloudflare Free SOC2 kapsamında ve trafik sınırı yok; ücretsiz planda kart bilgisi toplamak yasak.

**Üretilen:** 12 LLM karşılaştırma sayfası, önbelleğe yazma ücretleri, 3 yeni model (GPT-6.1 Terra, Gemini Helium,
Gemini 3.5 Flash-Lite). `check-site.mjs` artık karşılaştırma tanıtımlarındaki ve
`llms.txt` içindeki dolar tutarlarını kayıtla karşılaştırıyor.

**Ders:** Yanlışların çoğu koltuk sayısı ve SOC2 satırlarındaydı, liste fiyatında değil. Kayıt kontrol edilirken
satıcının plan karşılaştırma tablosunun tamamı okunur.

**Bağımsız incelemenin bulduğu ve düzeltilenler:** "Her durumda ucuz" cümleleri uzun istemlerde ve DeepSeek'in ucuz
saatlerinde yanlıştı; artık istem uzunluğuna göre ayrı yazılıyor. Hetzner'in en küçük sunucusu (CPX02) ve Atlas M30,
M40, M50 eksikti. 1 Ocak'ta değişecek sıralamalar tarihsizdi. Neon'un düşük fiyatı uyuyan bir veritabanına ait ama
not aksini söylüyordu. **Ders:** "her zaman" diyen bir cümle, eşiklerin iki yanında da hesaplanmadan yazılmaz.

## 1. Vardiya: 24 Aralık 2026

**Teşhis:** Hesap motoru sağlamdı ama insanların aradığı sayfalar yoktu, telefonda her sayfa yana taşıyordu.

**Üretilen (aynı gün yayınlandı):**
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
