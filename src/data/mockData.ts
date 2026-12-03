export type SensorType = 'Hastane' | 'Okul';
export interface Sensor {
  id: string;
  name: string;
  type: SensorType;
  lat: number;
  lng: number;
  limit: number; // DSÖ iç mekân sınırı (dB)
  base: number; // sokak arka plan seviyesi (dB)
}

export const SENSORS: Sensor[] = [
  { id: 'S1', name: 'Gazi Üniversitesi Hastanesi Önü', type: 'Hastane', lat: 39.9208, lng: 32.8215, limit: 35, base: 66 },
  { id: 'S2', name: 'Çankaya İlkokulu Kavşağı', type: 'Okul', lat: 39.9035, lng: 32.8597, limit: 35, base: 63 },
  { id: 'S3', name: 'Ankara Bilkent Şehir Hastanesi Acil Girişi', type: 'Hastane', lat: 39.9006, lng: 32.7536, limit: 35, base: 69 },
  { id: 'S4', name: 'Atatürk Fen Lisesi Caddesi', type: 'Okul', lat: 39.9145, lng: 32.8012, limit: 35, base: 60 },
];

export function sensorById(id: string): Sensor {
  return SENSORS.find((s) => s.id === id) ?? SENSORS[0];
}

export const WHO_INDOOR_LIMIT_DB = 35;

export const AUTHORITIES = [
  { name: 'T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı', role: 'Çevresel Gürültü Kontrol Yönetmeliği, gürültü haritaları ve eylem planları' },
  { name: 'Büyükşehir / İlçe Belediyeleri ve Zabıta', role: '5393 ve 5216 sayılı Kanunlar kapsamında yerel denetim ve yaptırım' },
  { name: 'Emniyet ve Jandarma', role: '5326 sayılı Kabahatler Kanunu m.36 (başkalarının huzur ve sükûnunu bozma)' },
  { name: 'Çalışma ve Sosyal Güvenlik Bakanlığı', role: 'İş sağlığı ve güvenliği (İSG): işyeri gürültü maruziyeti' },
  { name: 'Sağlık Bakanlığı', role: 'Gürültünün halk sağlığı etkilerinin izlenmesi ve hastane/klinik ortam standartları' },
];

// ---- Sağlık verileri ----
export const WHO_COMPARISON = [
  { name: 'DSÖ Hastane Servisi', alt: 30, ust: 35, grup: 'who' },
  { name: 'DSÖ Derslik', alt: 35, ust: 35, grup: 'who' },
  { name: 'DSÖ Karayolu (Lden)', alt: 53, ust: 53, grup: 'who' },
  { name: 'Kayseri Okul İç Mekân', alt: 41, ust: 57, grup: 'saha' },
  { name: 'Kayseri Hastane İç Mekân', alt: 46, ust: 58, grup: 'saha' },
  { name: 'Kayseri Cadde', alt: 62, ust: 72, grup: 'saha' },
];

export interface HealthScenario {
  id: string;
  title: string;
  desc: string;
  indoorDb: number;
  compliance: number;
  sleepRisk: number;
  focus: number;
  riskLabel: string;
}

export const HEALTH_SCENARIOS: HealthScenario[] = [
  { id: 'open', title: 'Kontrolsüz Ortam (Açık Pencere)', desc: 'Yalıtım ve ANC yok: dış cadde uğultusu, korna ve bahçe sesi sınıfa doğrudan girer.', indoorDb: 62, compliance: 12, sleepRisk: 80, focus: 42, riskLabel: 'Yüksek' },
  { id: 'passive', title: 'Yalnızca Pasif Yalıtım (Çift Cam / Cephe)', desc: 'Çift cam tiz sesleri iyi keser, ancak düşük frekanslı trafik uğultusunu (80–400 Hz) yeterince zayıflatamaz.', indoorDb: 48, compliance: 38, sleepRisk: 58, focus: 61, riskLabel: 'Orta-Yüksek' },
  { id: 'hybrid', title: 'Hibrit Pencere ANC (Sınav Sınıfı / Hassas Mekân)', desc: 'Çift cam tizi, pencere çerçevesindeki FxNLMS ters faz hoparlör dizisi düşük/orta frekansı bastırır; siren bypass güvenliği korur.', indoorDb: 34, compliance: 94, sleepRisk: 22, focus: 88, riskLabel: 'Düşük' },
];

export const HEALTH_MATRIX = [
  { dim: 'Kardiyovasküler & Stres', benefit: 'Kronik gürültü maruziyeti azalınca kortizol, tansiyon ve kalp hastalığı riski düşer (DSÖ: Lden >53 dB riskli).', risk: 'ANC kullanımına bağlı yanlış güven; kontrol bölgesi dışında artan ses.', measure: 'Kaynakta azaltma politikalarıyla birlikte kullanım; acil durumlar için otomatik şeffaf mod.' },
  { dim: 'Hastane İyileşme & Uyku', benefit: 'Yatak başı <35 dB hedefi; uyku bölünmesi ve deliryum riski azalır (ICU gürültü literatürü).', risk: 'Alarm/monitör seslerinin maskelenmesi riski.', measure: 'Kontrol bandı sınırlaması (~1 kHz altı), alarm bandı ANC dışında.' },
  { dim: 'Sınav Sınıfı & Bilişsel Odaklanma', benefit: 'Derslikte <35 dB: kulaklık takmadan sınav dikkati, okuma ve bilişsel performans korunur.', risk: 'Yüksek frekanslı ani seslerde (1–4 kHz) aktif ANC verimi düşüktür.', measure: 'Tiz sesler için çift cam/cephe pasif yalıtımı baskın; Pencere ANC uğultu ve dış konuşma için.' },
  { dim: 'Akustik Konfor (Kulaklıksız Çözüm)', benefit: 'Sınavda kulaklık/tıkacın yarattığı fiziksel rahatsızlık ve kopya riski olmadan oda genelinde sessizlik.', risk: 'Yüksek genlikli anti-gürültü pencere yakınında düşük frekans basınç hissi yaratabilir.', measure: 'Kademeli genlik, yumuşak devreye giriş ve çıkış bandı sınırlama (waterbed önleme).' },
  { dim: 'Acil Durum Güvenliği (Siren Maskeleme)', benefit: 'Siren algılandığında Pencere ANC anında bypass; hayati uyarı sınıftan duyulur.', risk: 'Gecikmeli algılama sireni maskeleyebilir.', measure: 'Blok tabanlı siren dedektörü (650–1600 Hz periyodik tarama) + otomatik şeffaf mod.' },
  { dim: 'Fiziksel Yapıcı Girişim Riski', benefit: 'Doğru fazda yıkıcı girişim 15–24 dB azalma sağlayabilir.', risk: 'Faz hatası >~60° olduğunda kazanç kaybolur, >120° ses artar (yapıcı girişim).', measure: 'Sınıf içi hata mikrofonlu kapalı döngü adaptasyon, ikincil yol tahmini ve gecikme sınırlama.' },
];

export const SOURCES = [
  { title: 'WHO Environmental Noise Guidelines for the European Region (2018)', note: 'Karayolu gürültüsü için Lden <53 dB, gece <45 dB, derslik/hastane iç mekân <35 dB önerisi.', url: 'https://www.who.int/europe/publications/i/item/9789289053563' },
  { title: 'NTU Singapore – Open-Window Active Noise Control (Lam et al., 2020)', note: 'Pencere çerçevesine yerleştirilen hoparlör dizisiyle oda içinde dış trafik gürültüsünün ~10 dB bastırılması.', url: '' },
  { title: 'Kuo, S. M. & Morgan, D. R. (1999). Active noise control: a tutorial review. Proc. IEEE 87(6)', note: 'FxLMS, feedforward/feedback ANC mimarileri ve ikincil yol modelleme.', url: '' },
  { title: 'Elliott, S. J. & Nelson, P. A. (1993). Active noise control. IEEE Signal Processing Magazine', note: 'Nedensellik kısıtı, kontrol bölgesi ve yüksek frekans sınırları.', url: '' },
  { title: 'PMC4056361 – Noise in the Intensive Care Unit', note: 'Yoğun bakımda gürültü, uyku bölünmesi ve deliryum ilişkisi.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4056361/' },
  { title: 'Erciyes Üniversitesi – Kayseri Gürültü Çalışması', note: 'Okul iç mekân 41–57 dBA, hastane 46–58 dBA, cadde 62–72 dBA; %41 baş ağrısı, %24 stres.', url: '' },
];
