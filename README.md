# VOICE-ANC — SESKOR 2.0

**SESKOR 2.0**, sınav sınıfları ve hassas mekanlar için geliştirilmiş, **gerçek zaman-domeni FxNLMS (Filtered-x Normalized Least Mean Squares)** algoritmasına dayalı etkileşimli bir **Sınıf / Pencere Aktif Gürültü Engelleme (ANC)** ve çevresel akustik analiz platformudur.

Tüm ANC ölçümleri sabit veya sahte değerler yerine, Python arka ucunda **16 kHz** örnekleme hızında gerçek sinyaller üzerinde **örnek-örnek (sample-by-sample)** çalışan adaptif filtre motoru tarafından hesaplanır.

---

## Özellikler

Platform dört ana modülden oluşur:

1. **Sınıf / Pencere ANC Laboratuvarı (`/anc-lab`)**
   - Gerçek zaman-domeni **FxNLMS** adaptif gürültü iptali simülasyonu.
   - 4 çalışma modu: `off` (kapalı), `passive` (çift cam/cephe pasif yalıtımı), `feedforward_fxlms` (ileri beslemeli ANC), `hybrid` (ileri besleme + geri besleme).
   - Filtre uzunluğu (`16–128`), adım büyüklüğü `μ` (`0.005–0.3`), DSP gecikmesi (`0–5 ms`), faz hatası (`0–180°`), sınav modu ve otomatik siren bypass parametrelerinin anlık kontrolü.
   - **A/B Dinleme Paneli** (orijinal, pasif/sınıf içi ve ANC sonrası WAV çıktıları), osiloskop dalga formu ve frekans bandı (`80–400 Hz`, `400–1000 Hz`, `1000–4000 Hz`) sönümleme analizi.
   - Kendi WAV dosyanızı yükleme veya tarayıcı mikrofonundan ses kaydedip FxNLMS motorundan geçirme desteği.
2. **Genel Bakış & Ankara Sensör Haritası (`/genel-bakis`)**
   - Leaflet tabanlı etkileşimli Ankara akustik sensör haritası (çevrimdışı durumda otomatik SVG yedeğine geçer).
3. **Canlı Ses & Bypass Analizi (`/ses-bypass`)**
   - Tarayıcı içi **MediaPipe Audio Classifier (YAMNet TFLite)** ile gerçek zamanlı çevresel ses sınıflandırması.
   - Ambulans / polis sireni gibi acil durum sesleri algılandığında ANC'nin güvenlik amacıyla otomatik olarak **BYPASS (şeffaf mod)** konumuna geçmesi.
4. **Sağlık & DSÖ Analizi (`/saglik-analizi`)**
   - Gürültü maruziyetinin Dünya Sağlık Örgütü (DSÖ) eşikleri açısından değerlendirilmesi ve karşılaştırmalı grafikler.

---

## Fiziksel ve DSP Modeli

`backend/anc_engine.py` içindeki akustik model şu sinyal zincirini uygular (`fs = 16 kHz`):

```text
Dış gürültü x[n] ──► Dış cephe referans mikrofonu (x_ref) ──► FxNLMS DSP: y[n] = w^T x_ref[n] (+ y_fb[n])
                 │                                                           │
                 └──► P(z): Çift cam pasif yalıtımı + gecikme ──► d[n]       ▼
                                                                   Pencere hoparlör dizisi ──► S(z)
                                                                                                │
                                                                   e[n] = d[n] + (S * y)[n] ◄───┘
```

* **Ağırlık güncellemesi (FxNLMS):** `w ← w - μ · e[n] · fx[n] / (‖fx‖² + ε)`, burada `fx = Ŝ * x_ref`.
* **Fiziksel sınırlar:** Nedensellik gecikmesi, yüksek frekansta koherans kaybı ve çift camın tiz frekanslardaki pasif yalıtımı doğrudan sinyal fiziğinden elde edilir.

### Yerleşik Test Senaryoları

| Senaryo ID | Adı | Beklenen Davranış |
|---|---|---|
| `exam_classroom` | Sınav Sınıfı / Okul Önü | Düşük/orta bantta güçlü ANC + tizde pasif pencere yalıtımı |
| `traffic_rumble` | Trafik / Motor Uğultusu | Yüksek düşük frekans (`80–320 Hz`) sönümlemesi |
| `cabin_hvac` | Klima / Havalandırma Fan Uğultusu | Dar bant harmoniklerde (`110 Hz`, `220 Hz`) çok yüksek yakınsama |
| `high_freq_horn` | Yüksek Frekanslı Korna / Tiz Gürültü | Kısa dalga boyunda ANC sınırı, pasif yalıtım baskın |
| `ambulance_siren` | Ambulans Sireni (Bypass Testi) | Siren dedektörü tetiklenir, ANC otomatik bypass olur |
| `mixed_city` | Karışık Şehir Sesi | Düşük bantta yüksek, yüksek bantta sınırlı sönümleme |

---

## Teknoloji Yığını

* **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS, Recharts, Leaflet, Lucide Icons, `@mediapipe/tasks-audio` (YAMNet)
* **Backend:** Python 3.10+, FastAPI, Uvicorn, NumPy, SciPy, Pydantic, `python-multipart`

---

## Kurulum ve Çalıştırma

### Gereksinimler
* [Node.js LTS](https://nodejs.org/)
* [Python 3.10+](https://www.python.org/)

### 1. Tek Tıkla Başlatma (Windows)
Proje ana dizinindeki `START-ALL.bat` dosyasına çift tıklayabilir veya terminalden çalıştırabilirsiniz:

```powershell
.\START-ALL.bat
```

Eksik `npm` ve `pip` bağımlılıklarını otomatik kurar, backend (`:8000`) ve frontend (`:5173`) sunucularını ayrı pencerelerde başlatır.

### 2. Manuel Kurulum ve Başlatma

Bağımlılıkları kurun:
```powershell
pip install -r backend/requirements.txt
npm install
```

İki ayrı terminalde servisleri başlatın:

**1. Terminal — Backend (FastAPI, port `8000`):**
```powershell
cd backend
python -m uvicorn main:app --reload --port 8000
```

**2. Terminal — Frontend (Vite, port `5173`):**
```powershell
npm run dev
```
*(PowerShell betik yürütme politikası uyarısı alırsanız `npm.cmd run dev` kullanın.)*

### Adresler
* **Uygulama Arayüzü:** http://localhost:5173/
* **FastAPI Swagger Dokümantasyonu:** http://localhost:8000/docs

---

## API Uç Noktaları

| Metot & Yol | Açıklama |
|---|---|
| `GET /api/health` | Sunucu, DSP motoru ve Ollama yapılandırma durumu |
| `GET /api/anc/scenarios` | Yerleşik test senaryoları ve örnekleme bilgileri |
| `POST /api/anc/simulate` | Seçilen senaryoyu FxNLMS motorundan geçirir (base64 WAV + telemetri) |
| `POST /api/anc/process-audio` | Yüklenen veya mikrofonla kaydedilen WAV dosyasını (maks. 25 MB) işler |
| `POST /api/anc/explain` | Deney sonuçlarının bilimsel yorumunu üretir (deterministik veya yerel Ollama) |

---

## Opsiyonel Yerel LLM Yorumu (Ollama)

`/api/anc/explain` uç noktası varsayılan olarak deterministik fizik yorumu döndürür. Yerel bir **Ollama** modeliyle zenginleştirmek için backend'i başlatmadan önce şu ortam değişkenlerini tanımlayabilirsiniz:

```powershell
$env:OLLAMA_URL = "http://localhost:11434"
$env:OLLAMA_MODEL = "llama3.1"
```

---

## Doğrulama ve Testler

```powershell
# FxNLMS DSP motoru birim testleri
cd backend
python test_anc_engine.py

# TypeScript tip kontrolü ve Vite üretim derlemesi
cd ..
npm run build
```

---

## Proje Yapısı

```text
.
├── backend/
│   ├── anc_engine.py        # Gerçek zaman-domeni FxNLMS DSP motoru
│   ├── main.py              # FastAPI REST API ve Ollama entegrasyonu
│   ├── requirements.txt     # Python bağımlılıkları
│   └── test_anc_engine.py   # DSP motoru testleri
├── public/
│   ├── mediapipe-wasm/      # MediaPipe Audio WASM çalışma zamanı
│   └── models/yamnet.tflite # Çevresel ses sınıflandırma modeli
├── src/
│   ├── components/          # Harita, yan menü, osiloskop, A/B oynatıcı ve sınıf akışı
│   ├── pages/               # ANC Lab, Genel Bakış, Canlı Ses & Bypass, Sağlık Analizi
│   ├── utils/               # Backend API istemcisi ve YAMNet sınıflandırıcı
│   ├── App.tsx              # Ana uygulama kabuğu ve siren bypass uyarısı
│   └── store.tsx            # Uygulama durumu yönetimi
├── START-ALL.bat            # Windows tek tıkla başlatıcı
├── BASLAT-OKU.md            # Kısa kurulum kılavuzu
└── package.json             # Frontend bağımlılıkları ve betikleri
```
