# GearLog — Araç ve Motosiklet Bakım Takip Uygulaması

**GearLog**, otomobil ve motosiklet sahiplerinin araçlarını, periyodik bakımlarını, kilometre geçmişini, sonraki bakım hatırlatmalarını ve fatura fotoğraflarını güvenle takip edebilmesi için geliştirilmiş **Expo + React Native + TypeScript + Supabase** tabanlı Türkçe mobil uygulamadır.

- **iOS Bundle Identifier:** `com.mvelinamli.gearlog`
- **Lisans:** MIT ([LICENSE](./LICENSE))

---

## Özellikler

- **Gerçek Supabase Kimlik Doğrulama:** E-posta ve şifre ile kayıt olma, giriş yapma, çıkış yapma ve `AsyncStorage` üzerinden kalıcı oturum yönetimi.
- **Araç Yönetimi (CRUD):** Otomobil ve motosiklet türü, marka, model, yıl, plaka, güncel kilometre ve not ekleme/güncelleme/silme.
- **Bakım Kayıtları (CRUD):** Bakım tarihi, bakım türü, tutar (`₺`), işlem kilometresi, notlar, sonraki bakım tarihi ve sonraki bakım kilometresi.
- **Özel Fatura Fotoğrafı Yükleme ve Görüntüleme:** Cihaz galerisinden gerçek fotoğraf seçimi (`expo-image-picker`), Supabase Storage özel (`private`) `invoices` kovasında kullanıcıya özel klasöre (`<user_id>/<vehicle_id>/...`) yükleme ve süreli imzalı bağlantı (`createSignedUrl`) ile görüntüleme.
- **İstatistikler ve Hatırlatmalar:** Toplam harcama, ortalama bakım maliyeti, araç bazlı ve bakım türü bazlı dağılım, aylık harcama özeti ve gecikmiş/yaklaşan bakım uyarıları.
- **Çok Ekranlı Yapı (8 Ekran):** Giriş/Kayıt, Garajım, Araç Detayı, Araç Ekle/Düzenle, Bakımlar, Bakım Ekle/Düzenle, İstatistikler ve Hesap.
- **Güvenlik:** Uygulama içinde kesinlikle `service_role` anahtarı kullanılmaz. Tüm tablolar ve depolama klasörleri Supabase Row Level Security (RLS) ile korunur.

---

## 1. Gereksinimler

- Node.js 20+ ve npm
- Kendi oluşturacağınız bir [Supabase](https://supabase.com) projesi
- Bağımsız (standalone) iOS Release derlemesi için macOS, Xcode ve CocoaPods

---

## 2. Kurulum

```bash
git clone https://github.com/mvelinamli/GearLog.git
cd GearLog
npm ci
```

### Ortam Değişkenleri (`.env`)

`.env.example` dosyasını `.env` olarak kopyalayın ve kendi Supabase proje bilgilerinizi girin:

```bash
cp .env.example .env
```

`.env` içeriği:

```env
EXPO_PUBLIC_SUPABASE_URL=https://PROJE_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=SUPABASE_ANON_PUBLIC_KEY
```

> **Önemli:** `.env` dosyası `.gitignore` içinde yer alır ve asla Git deposuna eklenmemelidir. Uygulamada yalnızca **anon / publishable** anahtar kullanın; `service_role` anahtarını asla istemci tarafına koymayın.

---

## 3. Supabase Veritabanı ve Özel Depolama Kurulumu

1. Supabase Dashboard üzerinden projenizi açın.
2. **SQL Editor** bölümüne gidin.
3. `supabase/migrations/001_initial_schema.sql` ve ardından `002_authenticated_api_grants.sql` dosyalarının içeriklerini sırayla çalıştırın. Data API açık, otomatik tablo erişimi kapalı olabilir; ikinci migrasyon yalnızca oturum açmış kullanıcıya gerekli CRUD yetkisini verir.

Bu migrasyon aşağıdakileri otomatik oluşturur:
- `public.vehicles` ve `public.maintenance_records` tabloları
- Kullanıcı sahipliğini zorunlu kılan sıkı **RLS politikaları** (`auth.uid() = user_id` ve araç-bakım çapraz sahiplik kontrolü)
- Özel (`public = false`) `invoices` Storage kovası ve yalnızca `<auth.uid()>/...` klasörüne izin veren Storage RLS politikaları.

### Canlı Demo ve Üretim İçin E-posta Doğrulama Notu
- **Sınıf / Canlı Demo Ortamı:** GearLog sınıf demosu, yeni kullanıcıların e-posta sahipliği doğrulaması beklemeden e-posta ve şifre ile anında oturum açabilmesi için e-posta onayı kapalı olarak çalışır. Bu tercih yalnızca kayıt sonrası onay adımını atlar; tüm veritabanı tabloları (`vehicles`, `maintenance_records`) ve özel fatura depolama kovası (`invoices`) için **Supabase Row Level Security (RLS)** ve kullanıcı bazlı veri izolasyonu eksiksiz şekilde aktif kalır.
- **Üretim (Production) Önerisi:** Gerçek kullanıcıların açık olarak kayıt olacağı üretim ortamlarında e-posta doğrulamasını (*Confirm email*) etkinleştirmeniz ve güvenli/güvenilir e-posta teslimatı için kendi **özel SMTP (Custom SMTP)** sağlayıcınızı yapılandırmanız önerilir. Uygulama hem anında oturum açılan demo yapılandırmasıyla hem de e-posta doğrulaması gerektiren üretim yapılandırmalarıyla uyumludur.

---

## 4. Bağımsız (Standalone) iOS Release Derlemesi (Expo Go Olmadan)

GearLog, geliştirme sunucusuna (Metro / Expo Go) bağımlı olmadan doğrudan iPhone üzerinde çalışacak **Release** iOS uygulaması olarak derlenebilir.

1. `.env` dosyasının doğru Supabase URL ve Anon anahtarıyla doldurulduğundan emin olun (Expo Release derlemesi `EXPO_PUBLIC_*` değişkenlerini JS paketine gömer).
2. Native iOS projesini oluşturun:

```bash
npx expo prebuild --platform ios
cd ios && pod install && cd ..
```

3. Xcode'da `ios/GearLog.xcworkspace` dosyasını açın:
   - **Signing & Capabilities** sekmesinde kendi Apple Developer Team hesabınızı seçin.
   - Bundle Identifier değerinin `com.mvelinamli.gearlog` olduğunu doğrulayın.
   - Üst çubuktan şema ayarını **Edit Scheme → Run → Build Configuration: Release** olarak seçin.
   - Kabloyla bağlı iPhone cihazınızı seçip **Run (⌘R)** veya **Product → Archive** ile bağımsız Release sürümünü yükleyin.

Release yapılandırmasında Metro sunucusu gerekmeden uygulama iPhone'da bağımsız olarak açılır.

---

## 5. Testler ve Doğrulama Komutları

```bash
# TypeScript tip kontrolü
npm run typecheck

# Otomatik birim ve bileşen testleri (sentetik verilerle)
npm test

# iOS üretim JS paketini doğrulama
npm run export:ios
```

---

## 6. 28 Aralık Canlı iPhone Demo Akışı

1. **Kayıt / Giriş:** Yeni bir hesap oluşturun veya mevcut hesapla giriş yapın (oturum uygulama kapatılıp açıldığında korunur).
2. **Araç Ekleme:** *Garaj* sekmesinden bir otomobil ve bir motosiklet ekleyin (marka, model, plaka, kilometre).
3. **Bakım ve Fatura Fotoğrafı:** Aracın detayına girip **+ Bakım Ekle** ile bakım türü, tutar, sonraki bakım tarihi/km girin ve **Galeriden Fatura Fotoğrafı Seç** ile cihaz galerisinden bir fotoğraf yükleyin.
4. **Özel Fatura Önizleme:** Kayıt kartındaki **Faturayı Gör** düğmesine basarak özel Supabase Storage kovasından imzalı URL ile faturayı açın.
5. **Güncelleme ve Silme:** Bir bakım kaydını veya aracı düzenleyip/silerek CRUD işlemlerini doğrulayın.
6. **İstatistikler:** *İstatistik* sekmesinden toplam harcamayı, kategori dağılımını ve yaklaşan bakım hatırlatmalarını gösterin.
7. **Hesap ve Güvenlik:** *Hesap* sekmesinden kullanıcı bilgilerini ve çıkış akışını gösterin.
