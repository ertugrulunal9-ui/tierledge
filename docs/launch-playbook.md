# TierLedge — $0 Yayın & 30 Günlük Doğrulama Rehberi

Bu rehber, TierLedge'i **sıfır ücretli servis, sıfır API, sıfır veritabanı** ile sadece **1 domain + ücretsiz statik barındırma** kullanarak yayına almak ve ilk 30 günde talebi doğrulamak için hazırlandı.

---

## 1. Netlify Ücretsiz Yayın (2 Yöntem)

### Yöntem A — En Hızlı (Git Olmadan Sürükle-Bırak)
1. Yerel bilgisayarında `web/` klasöründe `npm run build` çalıştır (`web/dist` klasörü oluşur).
2. Netlify hesabında **Sites → Add new site → Deploy manually** ekranına gir.
3. `web/dist` klasörünü sürükleyip bırak. 10 saniyede canlı URL alırsın.

### Yöntem B — Otomatik Yayın (Önerilen)
1. Klasörü bir GitHub reposuna gönder.
2. Netlify'da **Import from Git** → repoyu seç.
3. Proje kökündeki [netlify.toml](../netlify.toml) otomatik okunur (`base = "web"`, `command = "npm run build"`, `publish = "dist"`, `NODE_VERSION = "22"`).
4. **Site configuration → Domain management** kısmından aldığın domaini bağla (`CNAME` / `ALIAS` DNS kaydı); HTTPS otomatik açılır.

> **Önemli Netlify Free Uyarısı (Aralık 2026):**
> Yeni Netlify Free hesapları aylık **300 kredi** ile sınırlıdır (~**15 GB** bant genişliği veya **20 production deploy**; her GB 20 kredi, her deploy 15 kredi yer). Kredi sıfırlanırsa fatura çıkmaz ama site ay sonuna kadar duraklatılır (`paused`).
>
> Sık deploy yapıyorsan veya lansman gönderin viral olup 15 GB'ı zorlamaya başlarsa, aynı statik `web/dist` çıktısını **2 dakikada Cloudflare Pages Free** (sınırsız statik bant genişliği, ticari kullanım serbest, \$0) üzerine taşıyabilirsin.

### `tierledge.com` DNS & Yayın Sonrası SEO / GEO Ayarı
1. **Domain bağlama (Netlify → Domain management → Add custom domain → `tierledge.com`):**
   - Apex (`@` / `tierledge.com`): **`A` kaydı → `75.2.60.5`** (veya destekliyorsa `ALIAS`/`ANAME` → `apex-loadbalancer.netlify.com`).
   - `www` alt alanı: **`CNAME` kaydı → `<netlify-site-adi>.netlify.app`**.
   - Alternatif (Cloudflare DNS kullanırsan): Proxy kapalı (`DNS only`, gri bulut) ile Netlify HTTPS sertifikasını otomatik alır.
2. **GitHub repo adresi:** [siteConfig.ts](../web/src/lib/siteConfig.ts) içindeki `GITHUB_REPO` adresi **`ertugrulunal9-ui/tierledge`** olarak güncellendi (`Report outdated price/rule` linkleri buradan beslenir).
3. **Fiyat değişikliği bildirimi:** `/corrections/` sayfası ve `/changelog.xml` RSS beslemesi. E-posta formu kaldırıldı, çünkü arkasında e-posta gönderen bir sistem yoktu. Form ancak gönderim kurulunca geri gelir.
4. **Arama Motorları & Yapay Zeka (SEO + GEO) Kaydı:** Yayından sonra şu ücretsiz panellere `https://tierledge.com/sitemap.xml` gönder:
   - **Google Search Console** (89 indekslenebilir sayfa: ana sayfa, LLM fiyatları, ücretsiz planlar, servisler, alternatifler, karşılaştırmalar, krediler)
   - **Bing Webmaster Tools** (ChatGPT Search / Copilot dizinleri için önemli)
   - Yapay zeka yanıt motorları için otomatik üretilen uç noktaları doğrula: `/llms.txt`, `/llms-full.txt`, `/data/tierledge-dataset.json`, `/changelog.xml` ve paylaşım görselleri (`/og/home.png`).

---

## 2. 30 Günlük Go / No-Go Doğrulama Hedefleri

Şirket kurmadan ve aylık sabit masrafa girmeden önce ilk 30 günde ölçülecek 2 net sinyal:

| Metrik | Devam / Gelirleştirme ("Go") Eşiği |
| :--- | :--- |
| Tekil geliştirici ziyareti | **3.000+** |
| Resmi sağlayıcı / alternatif tıklaması | **150+** |

*(Çerezsiz, sıfır takipçi bir sayaç veya ilk 30 günde sadece referral ve GitHub Issue geri bildirimi ile ölçebilirsin.)*

---

## 3. İnsan Tonlu Lansman Taslakları (AI Slop Olmayan)

### Show HN Draft (`news.ycombinator.com`)

> **Olduğu gibi yapıştırma.** Hacker News, yapay zekâyla yazılmış veya düzenlenmiş metni kabul etmiyor. Aşağıdaki metni yalnızca konu listesi olarak kullan, gönderiyi kendi cümlelerinle yaz. Rakamları göndermeden önce siteden kontrol et.

**Title:** `Show HN: TierLedge – Full-stack pricing cliff simulator and no-paywall startup credit filter`

**Text:**
> I built a small static tool to model where "free tier" SaaS stacks actually jump in price—and to filter startup credit programs without a $99/yr membership wall.
>
> A few things I got tired of running into across existing calculators and perk lists:
> - LLM token calculators rarely model the surrounding stack (commercial terms, seat fees, daily email caps, egress, compliance jumps).
> - Paid startup perk directories advertise "$500K+ in credits!" even when bootstrapped solo founders can only claim a fraction directly for free.
> - Dead or paused programs stay listed for months.
>
> What TierLedge includes right now (records last checked between Dec 20 and Dec 27, 2026):
> - 27 infrastructure services (Vercel, Cloudflare, Netlify, GitHub Pages, Railway, Render, Heroku, Fly.io, Hetzner, DigitalOcean, Supabase, Neon, PlanetScale, Render Postgres, Heroku Postgres, Turso, MongoDB Atlas, Clerk, Auth0, WorkOS, Firebase Authentication, Supabase Auth, Better Auth, Resend, Amazon SES, Postmark, Cloudflare Email Service) + 18 LLM API models.
> - Explicit "Show math" formulas and blunt field notes per tier (e.g., Clerk's $0.02/MRU cliff past 50K, Supabase's $25 -> $599 SOC2 jump, Netlify's 300-credit / ~15 GB hard pause on new Free accounts, Resend's 100/day cap).
> - 22 credit programs split by marketing headline vs. realistic solo/funded value (DigitalOcean Hatch and the Anthropic program flagged paused). Right now a bootstrapped registered company sees ~$1.70M in headline numbers vs. ~$110K realistic direct self-serve value.
> - AI agents read the vendor pages and keep the data current; tierledge.com/corrections/ lists the wrong prices, limits and rules we fixed.
> - Stack state encodes into the URL query string, zero cookies, zero accounts, zero backend.
>
> Engine and policy watcher are written in Rust (`serde(deny_unknown_fields)`) with penny-for-penny parity tests against the browser JS calculator. Feedback on missing cliffs or outdated rates is very welcome.

### Reddit Draft (`r/SaaS` / `r/webdev`)

**Title:** `I built a free price simulator for 27 developer services and 22 startup credit programs—here are the sharpest hidden pricing cliffs`

**Body:**
> While pricing out early-stage SaaS stacks, I kept seeing two recurring traps: free tiers that quietly jump 10x–24x on one rule, and paid perk sites advertising "$1M+ in credits" where bootstrapped founders actually get rejected after paying the fee.
>
> So I built **TierLedge**—a free static calculator with zero sign-up wall, zero cookies, and open arithmetic on every line:
>
> A few real December 2026 numbers that surprised me:
> 1. **Netlify Free (new accounts):** The old 100 GB tier is gone; new accounts cap at 300 credits/mo (~15 GB max, 15 credits/deploy) and pause sites at 0.
> 2. **Clerk:** Free up to 50K retained users, then $0.02/MRU ($1,025/mo at 100K users).
> 3. **Supabase SOC2:** Pro ($25/mo) to Team ($599/mo)—a 24x jump if an enterprise buyer asks for SOC2.
> 4. **Resend Free:** The 100 emails/day cap triggers $20 Pro on launch spikes well before 3,000 emails/mo.
> 5. **Startup credits reality check:** Out of $1.70M in headline totals across 22 programs, a bootstrapped registered founder realistically qualifies for ~$110K directly (and DigitalOcean Hatch and the Anthropic program accept no applications right now).
>
> AI agents read the vendor pages and keep the data current, and tierledge.com/corrections/ lists the wrong prices, limits and rules we fixed. Everything runs client-side from validated JSON files so you can inspect every formula with "Show math" and share your stack via URL. If any provider changed a limit recently, let me know so I can update the dataset.
