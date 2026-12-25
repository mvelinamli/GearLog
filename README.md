# GearLog v1.1 — Araç ve Motosiklet Bakım ve Sahiplik Takip Uygulaması

**GearLog**, otomobil ve motosiklet sahiplerinin araçlarını, periyodik bakımlarını, yakıt tüketimini, araç belgelerini, kilometre geçmişini, hatırlatmalarını ve özel fatura fotoğraflarını güvenle takip edebilmesi için geliştirilmiş **Expo + React Native + TypeScript + Supabase** tabanlı Türkçe mobil uygulamadır.

- **Sürüm:** `1.1.0` (iOS Build `3`)
- **iOS Bundle Identifier:** `com.mvelinamli.gearlog`
- **Lisans:** MIT ([LICENSE](./LICENSE))

---

## v1.1 Özellik Özeti

### Faz 1 — Çekirdek Bakım, Kilometre ve Bildirimler
- **Kararlı Bakım Kategorileri ve Döngü Yönetimi:** Her bakım kaydı kararlı `service_category_id` (veya özel `custom:<slug>`) ile saklanır. Aynı araç ve aynı bakım kategorisindeki daha yeni bir bakım, yalnızca o döngüdeki eski hatırlatmayı geçersiz kılar; başka bakımları veya diğer araçları bastırmaz.
- **Yerel Tarih ve Kilometre Bildirimleri:** Bildirim izni yalnızca kullanıcı Hesap ekranından hatırlatmaları açtığında istenir. Tarih bildirimleri yerel olarak planlanır; kilometre uyarıları yalnızca uygulama ön planda kilometre güncellendiğinde kontrol edilir (sahte arka plan kilometre takibi yoktur). Gün ve km eşikleri kullanıcı tarafından yapılandırılabilir.
- **Yerel Tarih Seçici & Araç Paneli:** Native tarih seçici (`@react-native-community/datetimepicker`), hızlı kilometre güncelleme, atomik tek yönlü (monotonic) sunucu kilometre artırma RPC (`advance_vehicle_mileage`) ve hatalı girişler için açıklamalı explicit düzeltme (`correct_vehicle_mileage` + `mileage_audit_logs`).
- **Kamera + Galeri Fatura Yükleme ve Güvenli Geri Alma:** Görseller yüklenmeden önce doğrulanır, boyutlandırılır ve sıkıştırılır (`expo-image-manipulator`). Veritabanı kaydı başarısız olursa yalnızca yeni yüklenen referanssız dosya silinir; eski dosya yalnızca kayıt onaylandıktan sonra temizlenir.

### Faz 2 — Belgeler, Yakıt, TCO, Şablonlar ve PDF
- **Araç Belgeleri:** Muayene (TÜVTÜRK), Trafik Sigortası, Kasko, Garanti ve Ruhsat kayıtları; kullanıcı tarihleri, özel belge görselleri, bitiş hatırlatmaları ve çifte sayımı önlemek için **TCO'ya dahil et** anahtarı.
- **Yakıt Tüketimi (Tam / Kısmi Dolum):** `L/100km` yalnızca ardışık iki **Tam Depo** kaydı arasında hesaplanır ve aradaki **Kısmi Dolum** litreleri doğru şekilde aralığa dahil edilir.
- **Toplam Sahip Olma Maliyeti (TCO):** Bakım + Yakıt + TCO'ya dahil belgeler çifte sayım olmadan araç, kategori ve ay bazında raporlanır.
- **Kullanıcı Tanımlı Bakım Şablonları:** Motosiklet ve otomobil için kullanıcı kendi km/gün aralıklarını tanımlar (GearLog üretici aralıklarını veya yasal süreleri varsaymaz).
- **Servis / Parça Alanları ve PDF Paylaşımı:** Bakım kayıtlarında servis/usta ve parça alanları; araç panelinden kullanıcı talebiyle cihazda oluşturulan PDF dijital servis geçmişi paylaşımı (`expo-print` + `expo-sharing`).

### Faz 3 — Yerel OCR, Çevrimdışı Kuyruk ve Güvenli Oturum
- **Opsiyonel Yerel Sayaç OCR:** Fotoğraf hiçbir sunucuya yüklenmez. Yerel Apple Vision native modülü bağlıysa cihaz içi okuma yapılır; bağlı değilse kullanıcıya açık bilgi verilerek elle girişe düşülür.
- **Dayanıklı Çevrimdışı Okuma/Yazma Kuyruğu:** Kullanıcıya özel izole önbellek ve kuyruk (`AsyncStorage`), idempotent `client_request_id`, üstel geri çekilme (exponential backoff), sunucu `version` alanı ile çakışma tespiti (`VERSION_CONFLICT`) ve veri kaybı olmadan açık çakışma çözümü (*Yerel Veriyi Koru* / *Sunucuyu Koru*).
- **Güvenli Oturum Depolama ve Auth Koruması:** Supabase oturum belirteçleri iOS Keychain / Android Keystore (`expo-secure-store`, parçalı depolama) üzerinde saklanır; mevcut v1.0.1 `AsyncStorage` oturumları ilk açılışta şeffaf biçimde taşınır ve belirteçler loglanmaz. Hesap değişiminde kuyruk işlemi anında durdurulur.

---

## 1. Kurulum ve `.env`

```bash
cd GearLog
npm install
cp .env.example .env
```

`.env` içine kendi Supabase projenizin yalnızca **anon / publishable** anahtarını girin (`service_role` kesinlikle kullanılmaz):

```env
EXPO_PUBLIC_SUPABASE_URL=https://PROJE_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=SUPABASE_ANON_PUBLIC_KEY
```

---

## 2. Veritabanı Migrasyon Planı, Yedekleme ve Geri Alma (Rollback)

`003_v1_1_ownership_suite.sql` tamamen **eklemelidir (additive)** ve cihazlarda kurulu mevcut **v1.0.1** uygulamasıyla geriye dönük uyumludur.

### Uygulama Adımları (Hosted Supabase)
1. **Yedek Alın:** Supabase Dashboard → **Database → Backups** bölümünden güncel yedeği doğrulayın veya manuel snapshot alın.
2. **Sıralı Migrasyonları Çalıştırın (SQL Editor):**
   - `supabase/migrations/001_initial_schema.sql` (v1.0.0)
   - `supabase/migrations/002_authenticated_api_grants.sql` (v1.0.1)
   - `supabase/migrations/003_v1_1_ownership_suite.sql` (v1.1.0 — yeni tablolar, `version`/`client_request_id` sütunları, atomik kilometre RPC/tetikleyicileri, zorunlu RLS ve `authenticated` yetkileri)
3. **Doğrulama:** Mevcut v1.0.1 istemcisinin hâlâ araç/bakım listeleyip ekleyebildiğini ve yeni v1.1 istemcisinin yakıt/belge/şablon/kilometre RPC akışlarını çalıştırdığını doğrulayın.

### Geri Alma (Rollback) Politikası
- **Kritik Kural:** Gerçek kullanıcı verisi (v1.1 kayıtları) yazıldıktan sonra **asla yıkıcı `down` migrasyonu çalıştırmayın**.
- `003_v1_1_ownership_suite.sql` tamamen eklemeli ve v1.0.1 istemcileriyle geriye dönük uyumludur. Mobil uygulama sürümünü v1.0.1'e geri almanız gerekirse **veritabanı şemasını koruyun**; böylece hiçbir kullanıcı verisi kaybolmaz.
- `supabase/migrations/rollback/003_v1_1_ownership_suite_down.sql` yalnızca boş veya sentetik test veritabanlarında kullanılmalıdır.

---

## 3. Demo vs Üretim Kimlik Doğrulama Notu

- **Sınıf / Canlı Demo Ortamı:** GearLog demo kurulumunda kullanıcıların e-posta onayı beklemeden e-posta ve şifre ile anında oturum açabilmesi için Supabase *Confirm email* ayarı kapalı tutulur. Bu ayar yalnızca kayıt onayını kaldırır; tüm tablolar ve özel depolama klasörü için **zorunlu RLS** eksiksiz biçimde aktiftir.
- **Üretim (Production) Önerisi:** Genel kullanıma açık üretim ortamlarında Supabase Dashboard üzerinden **Confirm email** özelliğini etkinleştirmeniz, şifre sıfırlama bağlantıları için Deep Link (`gearlog://`) yönlendirme URL'lerini tanımlamanız ve teslimat güvenilirliği için **Custom SMTP** yapılandırmanız önerilir. Uygulama her iki modla da uyumludur.

---

## 4. Bilinen Sınırlamalar (Cihaz Gerektiren Özellikler)

- **Apple Vision Yerel OCR:** Yerel Swift/Obj-C Apple Vision köprüsü (`ios/GearLog/GearLogOdometerOCR.swift` ve `GearLogOdometerOCR.m`) Xcode projesine bağlanmıştır; yalnızca cihaz içi `file://` görsellerini okur, hiçbir fotoğrafı sunucuya yüklemez veya loglamaz. Fiziksel iPhone derlemesi dışındaki ortamlarda (ör. simülatör/Android) uygulama güvenli biçimde elle kilometre girişine düşer.
- **Yerel Bildirimler, Kamera, Keychain ve PDF Paylaşımı:** Fiziksel iPhone / Xcode Release derlemesi üzerinde son kullanıcı testi gerektirir.

---

## 5. Testler ve Doğrulama Komutları

```bash
npm run typecheck
npm test -- --watchAll=false
npm run export:ios
```
