# SESKOR 2.0 - Kurulum ve Calistirma

SESKOR 2.0 iki parcadan olusur:
- **Frontend**: React + Vite + TypeScript (http://localhost:5173)
- **Backend**: Python FastAPI, gercek zaman-domeni FxNLMS Sinif / Pencere ANC motoru (http://localhost:8000)

## Gereksinimler
- Node.js LTS (https://nodejs.org)
- Python 3.10+ (https://www.python.org)

## Kurulum
```
pip install -r backend/requirements.txt
npm install
```

## Calistirma
`START-ALL.bat` dosyasina cift tiklayin: backend (`uvicorn main:app --reload --port 8000`) ve frontend (`npm run dev`) ayri pencerelerde acilir; tarayici http://localhost:5173/ adresinde ANC Laboratuvari ile baslar.

Manuel:
```
cd backend
python -m uvicorn main:app --reload --port 8000
# baska bir terminalde
npm run dev
```
PowerShell script hatasi verirse `npm.cmd` kullanin.
1
## Dogrulama
```
cd backend
python test_anc_engine.py     # FxNLMS motoru testleri
cd ..
npm run build                 # TypeScript + Vite derleme
```
API dokumantasyonu: http://localhost:8000/docs

## Notlar
- ANC islemi tamamen backend'de, gercek sinyaller uzerinde ornek-ornek calisir. Backend kapaliysa ANC Laboratuvari uyari gosterir.
- Kulaklikla dinleme (A/B paneli) ve mikrofonla kayit icin tarayici izni gerekir; mikrofon icin `localhost` guvenli kaynak sayilir.
- Harita ilk kullanimda internetten karo indirir; internet yoksa SVG yedege gecer. Canli ses analizi (YAMNet) yuklenemezse simulasyona gecer.
- Opsiyonel yerel LLM yorumu: `OLLAMA_URL=http://localhost:11434` (ve istege bagli `OLLAMA_MODEL`) ortam degiskenini backend'i baslatmadan once tanimlayin; `/api/anc/explain` Ollama'yi kullanir, yoksa deterministik fizik yorumuna doner.

## API
| Uc nokta | Aciklama |
|---|---|
| `GET /api/health` | Sunucu ve DSP motoru durumu |
| `GET /api/anc/scenarios` | Yerlesik test senaryolari |
| `POST /api/anc/simulate` | Senaryoyu FxNLMS'den gecirir (3 WAV base64 + telemetri) |
| `POST /api/anc/process-audio` | Yuklenen / mikrofonla kaydedilen WAV'i isler |
| `POST /api/anc/explain` | Deney ozeti (deterministik, Ollama'ya hazir) |
