"""
SESKOR 2.0 - Gercek zaman-domeni Sinif / Pencere ANC motoru (FxNLMS).

Tum sonuclar gercek sinyaller uzerinde, ornek-ornek (sample-by-sample) calisan adaptif
filtre ile uretilir. Sabit / sahte sayi yoktur; her dB degeri islenmis sinyalin RMS
enerjisinden hesaplanir.

Fiziksel model (fs = 16 kHz, sinav sinifi / hassas mekan pencere ANC):

    dis ortam gurultusu x[n] --> dis cephe referans mikrofonu (x_ref = x + mikrofon gurultusu)
                             \\--> P(z): cift cam / cephe pasif yalitimi + yayilim gecikmesi --> d[n] (sinif ici)
    DSP: y[n] = w^T x_ref[n]        (+ geri besleme y_fb[n], hibrit modda)
         pencere cercevesi hoparlor dizisi --> S(z) --> sinif ici dinleme bolgesi / hata mikrofonu
    e[n] = d[n] + (S * y)[n]        (yikici girisim)
    W(z) guncellemesi (FxNLMS):  w <- w - mu * e[n] * fx[n] / (||fx||^2 + eps),  fx = S_hat * x_ref

Onemli fiziksel etkiler (hepsi olculur, hicbiri elle verilmez):
  * Nedensellik: P(z) gecikmesi (~0.4 ms) ikincil yol + DSP gecikmesinden buyukse genis bantli
    iptal bozulur; DSP gecikmesi arttikca yuksek frekans once kaybolur.
  * Koherans kaybi: dis mikrofon ile sinif ici arasindaki zamanla degisen faz sapmasi
    (dagnik ses alani / hava akimi) ~ 2*pi*f*delta ile buyur; yuksek frekansta iptal siniri duser.
  * Pasif yalitim: pencere/cephe yuksek frekansi zaten zayiflatir (dusuk frekans ugultuda zayif).
"""
from __future__ import annotations

import base64
import io
import time
import wave
from dataclasses import asdict, dataclass
from typing import Any

import numpy as np
from scipy.io import wavfile
from scipy.signal import (
    butter,
    firwin2,
    hilbert,
    lfilter,
    minimum_phase,
    resample_poly,
    sosfilt,
    sosfiltfilt,
    welch,
)

FS = 16000
DURATION_S = 4.0
N_DEFAULT = int(FS * DURATION_S)
TARGET_RMS = 0.1  # -20 dBFS: tum girisler bu seviyeye normalize edilir
SOUND_SPEED = 343.0
MODES = ("off", "passive", "feedforward_fxlms", "hybrid")
MAX_UPLOAD_SECONDS = 10.0
MIN_UPLOAD_SECONDS = 0.5

BANDS = {
    "low_80_400hz_db": (80.0, 400.0),
    "mid_400_1000hz_db": (400.0, 1000.0),
    "high_1000_4000hz_db": (1000.0, 4000.0),
}

SCENARIOS: dict[str, dict[str, str]] = {
    "exam_classroom": {
        "name": "Sınav Sınıfı / Okul Önü",
        "description": "Sınav esnasında dışarıdan gelen cadde uğultusu (80–320 Hz), bahçe/koridor konuşması ve uzak korna karışımı.",
        "expectation": "Düşük/orta bantta güçlü ANC + tizde pasif pencere yalıtımı",
    },
    "traffic_rumble": {
        "name": "Trafik / Motor Uğultusu",
        "description": "80–320 Hz ağırlıklı yoğun yol ve motor uğultusu + hafif geniş bant yol sesi. Pencere ANC'nin en yüksek verim aldığı senaryo.",
        "expectation": "Yüksek düşük frekans sönümlemesi",
    },
    "cabin_hvac": {
        "name": "Klima / Havalandırma Fan Uğultusu",
        "description": "110 Hz ve 220 Hz harmonikli dış ünite / klima fan sesi. Dar bant + düşük frekans: çok güçlü yakınsama.",
        "expectation": "Çok yüksek sönümleme (dar bant)",
    },
    "high_freq_horn": {
        "name": "Yüksek Frekanslı Korna / Tiz Gürültü",
        "description": "1800–2800 Hz ani, titreşimli korna darbeleri. Dalga boyu kısa: ANC zayıflar, çift cam pasif yalıtımı öne çıkar.",
        "expectation": "ANC sınırı, pasif yalıtım baskın",
    },
    "ambulance_siren": {
        "name": "Ambulans Sireni (Bypass Testi)",
        "description": "650–1500 Hz taramalı acil durum sireni + arka plan uğultusu. Siren dedektörünü tetikler; ANC çıkışı sıfırlanır.",
        "expectation": "Otomatik bypass (şeffaf mod)",
    },
    "mixed_city": {
        "name": "Karışık Şehir Sesi",
        "description": "Düşük frekanslı trafik uğultusu + orta/yüksek frekanslı şehir sesi, geri vites sinyali ve darbeler.",
        "expectation": "Düşük bantta iyi, yüksek bantta sınırlı sönümleme",
    },
}


# --------------------------------------------------------------------------------------
# Parametreler
# --------------------------------------------------------------------------------------
@dataclass
class AncParams:
    mode: str = "hybrid"
    filter_length: int = 64
    step_size: float = 0.08
    delay_ms: float = 0.0
    phase_error_deg: float = 0.0
    siren_bypass_enabled: bool = True
    exam_mode: bool = True
    seed: int = 7

    def validated(self) -> "AncParams":
        if self.mode not in MODES:
            raise ValueError(f"Geçersiz mod: {self.mode}. Geçerli: {', '.join(MODES)}")
        return AncParams(
            mode=self.mode,
            filter_length=int(min(128, max(16, int(self.filter_length)))),
            step_size=float(min(0.3, max(0.005, float(self.step_size)))),
            delay_ms=float(min(5.0, max(0.0, float(self.delay_ms)))),
            phase_error_deg=float(min(180.0, max(0.0, float(self.phase_error_deg)))),
            siren_bypass_enabled=bool(self.siren_bypass_enabled),
            exam_mode=bool(self.exam_mode),
            seed=int(self.seed),
        )


# --------------------------------------------------------------------------------------
# Yardimcilar
# --------------------------------------------------------------------------------------
def _rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x)) + 1e-30))


def _db(x: np.ndarray) -> float:
    """Kararli durum (ikinci yari) RMS seviyesi, dBFS."""
    seg = x[len(x) // 2:]
    return float(20.0 * np.log10(_rms(seg) + 1e-9))


def _normalize(x: np.ndarray, rms: float = TARGET_RMS) -> np.ndarray:
    x = np.asarray(x, dtype=np.float64)
    x = x - np.mean(x)
    x = x * (rms / (_rms(x) + 1e-12))
    peak = float(np.max(np.abs(x)) + 1e-12)
    if peak > 0.95:
        x = x * (0.95 / peak)
    return x


def _bandnoise(rng: np.random.Generator, n: int, lo: float, hi: float, order: int = 4) -> np.ndarray:
    sos = butter(order, [lo, hi], btype="band", fs=FS, output="sos")
    y = sosfilt(sos, rng.standard_normal(n + 2000))[2000:]
    return y / (np.std(y) + 1e-12)


def fractional_delay_fir(delay: float, half_width: int = 12) -> np.ndarray:
    """Pencereli sinc ile kesirli gecikme FIR'i (DC kazanci 1)."""
    ntaps = int(np.ceil(delay)) + half_width + 1
    n = np.arange(ntaps, dtype=np.float64)
    xx = n - delay
    h = np.sinc(xx)
    win = np.where(np.abs(xx) <= half_width + 1, 0.5 * (1 + np.cos(np.pi * xx / (half_width + 1))), 0.0)
    h = h * win
    return h / np.sum(h)


def _group_delay_ms(h: np.ndarray) -> float:
    e = h ** 2
    return float(np.sum(np.arange(len(h)) * e) / (np.sum(e) + 1e-30) / FS * 1000.0)


# --------------------------------------------------------------------------------------
# Akustik yollar
# --------------------------------------------------------------------------------------
PRIMARY_DELAY_SAMPLES = 6.0  # referans mikrofon -> kulak zari (~0.375 ms, ~13 cm)


def _build_primary_path() -> np.ndarray:
    """Kulak yastigi pasif yalitimi (minimum faz) + yayilim gecikmesi."""
    freqs = [0, 100, 200, 500, 1000, 2000, 3000, 4000, 6000, 8000]
    gains_db = [-2.5, -3.5, -6.0, -11.0, -18.0, -25.0, -29.0, -32.0, -36.0, -38.0]
    lin = 10 ** (np.array(gains_db) / 20.0)
    # minimum_phase() girisin magnitude'unun karekokunu verir -> kare ile besle
    h_lin = firwin2(129, freqs, lin ** 2, fs=FS)
    h_min = minimum_phase(h_lin, method="homomorphic")
    return np.convolve(h_min, fractional_delay_fir(PRIMARY_DELAY_SAMPLES))


def _build_secondary_base() -> np.ndarray:
    """Hoparlor surucusu + kulak boslugu: 40 Hz yuksek geciren, 5.5 kHz alcak geciren, ~1.5 ornek gecikme."""
    hp = butter(2, 40, btype="high", fs=FS, output="sos")
    lp = butter(2, 5500, btype="low", fs=FS, output="sos")
    imp = np.zeros(256)
    imp[0] = 1.0
    ir = sosfilt(lp, sosfilt(hp, imp))
    ir = np.convolve(ir, fractional_delay_fir(1.5))
    return ir[:128].copy()


PRIMARY_PATH = _build_primary_path()
SECONDARY_BASE = _build_secondary_base()


def build_secondary_true(delay_ms: float) -> np.ndarray:
    extra = delay_ms * FS / 1000.0
    if extra <= 1e-9:
        return SECONDARY_BASE.copy()
    return np.convolve(SECONDARY_BASE, fractional_delay_fir(extra))


def identify_secondary(s_true: np.ndarray, rng: np.random.Generator, n: int = 32768, snr_db: float = 45.0) -> np.ndarray:
    """Beyaz gurultu ile cevrimdisi sistem tanima: S_hat (olcum gurultulu gercek tahmin)."""
    u = rng.standard_normal(n) * 0.1
    v = lfilter(s_true, [1.0], u)
    v = v + rng.standard_normal(n) * (_rms(v) * 10 ** (-snr_db / 20.0))
    nf = 1 << int(np.ceil(np.log2(n + len(s_true))))
    U = np.fft.rfft(u, nf)
    V = np.fft.rfft(v, nf)
    H = V * np.conj(U) / (np.abs(U) ** 2 + 1e-8 * np.mean(np.abs(U) ** 2))
    return np.fft.irfft(H, nf)[: len(s_true)]


def _jitter(x: np.ndarray, rng: np.random.Generator, rms_samples: float = 0.6) -> np.ndarray:
    """Zamanla degisen kesirli gecikme (~250 Hz bant): dagnik alan / turbulans kaynakli koherans kaybi.\n    Adaptif filtre bu hizli degisimi izleyemez; kayip ~ 2*pi*f*delta ile frekansla buyur."""
    n = len(x)
    z = rng.standard_normal(n + 4000)
    sos = butter(2, 250.0, btype="low", fs=FS, output="sos")
    delta = sosfilt(sos, z)[4000:]
    delta = delta * (rms_samples / (np.std(delta) + 1e-12))
    delta = np.clip(delta, -1.5, 1.5)
    idx = np.arange(n) - delta
    return np.interp(idx, np.arange(n), x)


# --------------------------------------------------------------------------------------
# Senaryo sentezleyicileri (4 sn, 16 kHz, mono, RMS 0.1)
# --------------------------------------------------------------------------------------
def _t(n: int) -> np.ndarray:
    return np.arange(n) / FS


def synth_traffic_rumble(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    t = _t(n)
    rumble = _bandnoise(rng, n, 80, 320)
    am = 1.0 + 0.15 * np.sin(2 * np.pi * 0.6 * t + rng.uniform(0, 6.28))
    engine = np.zeros(n)
    for f, a in ((96.0, 0.55), (128.0, 0.45), (192.0, 0.35), (256.0, 0.25)):
        wob = 0.5 * np.sin(2 * np.pi * 0.3 * t + rng.uniform(0, 6.28))
        engine += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28) + wob)
    road = _bandnoise(rng, n, 400, 2500, 2)
    return _normalize(rumble * am + engine + 0.07 * road)


def synth_cabin_hvac(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    t = _t(n)
    drift = 0.4 * np.sin(2 * np.pi * 0.2 * t)
    ph = 2 * np.pi * np.cumsum(110.0 + drift) / FS
    tonal = (
        np.sin(ph + rng.uniform(0, 6.28))
        + 0.6 * np.sin(2 * ph + rng.uniform(0, 6.28))
        + 0.15 * np.sin(3 * ph + rng.uniform(0, 6.28))
    )
    fan = _bandnoise(rng, n, 100, 125, 2)
    hiss = _bandnoise(rng, n, 200, 3000, 2)
    return _normalize(tonal + 0.25 * fan + 0.03 * hiss)


def synth_high_freq_horn(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    t = _t(n)
    env = np.zeros(n)
    for a, b in ((0.3, 0.8), (1.2, 1.9), (2.4, 3.0), (3.3, 3.9)):
        env[(t >= a) & (t < b)] = 1.0
    win = np.hanning(120)
    env = np.convolve(env, win / win.sum(), mode="same")
    vib = np.sin(2 * np.pi * 3.5 * t)
    horn = np.zeros(n)
    for f, a, k in ((1850.0, 1.0, 60.0), (2300.0, 0.8, 70.0), (2750.0, 0.6, 80.0)):
        ph = 2 * np.pi * np.cumsum(f + k * vib) / FS
        horn += a * np.sin(ph + rng.uniform(0, 6.28))
    tiz = _bandnoise(rng, n, 1500, 3800, 4)
    low = _bandnoise(rng, n, 80, 300, 2)
    return _normalize(env * horn + 0.12 * tiz + 0.03 * low)


def synth_ambulance_siren(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    t = _t(n)
    f = 1075.0 + 425.0 * np.sin(2 * np.pi * t / 2.0 - np.pi / 2)  # 650 -> 1500 Hz wail
    ph = 2 * np.pi * np.cumsum(f) / FS
    siren = np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph)
    rumble = _bandnoise(rng, n, 80, 320)
    return _normalize(siren + 0.25 * rumble)


def synth_mixed_city(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    t = _t(n)
    rumble = _bandnoise(rng, n, 80, 320)
    city = _bandnoise(rng, n, 500, 3000) * (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 3.7 * t + rng.uniform(0, 3))))
    beeper_on = ((t * 2.0) % 1.0) < 0.5
    sm = np.hanning(160)
    beeper = np.convolve(beeper_on.astype(float), sm / sm.sum(), mode="same") * np.sin(2 * np.pi * 1000.0 * t)
    clicks = np.zeros(n)
    hf = _bandnoise(rng, n, 3000, 6000, 2)
    for c in rng.uniform(0.2, 3.7, size=6):
        i = int(c * FS)
        L = int(0.02 * FS)
        clicks[i : i + L] += hf[i : i + L] * np.exp(-np.arange(min(L, n - i)) / (0.005 * FS))
    return _normalize(rumble + 0.45 * city + 0.2 * beeper + 0.5 * clicks)


def synth_exam_classroom(rng: np.random.Generator, n: int = N_DEFAULT) -> np.ndarray:
    """Sinav sinifi penceresine disaridan gelen cadde ugultusu + bahce konusmasi + uzak korna."""
    t = _t(n)
    rumble = _bandnoise(rng, n, 80, 320)
    bus = 0.55 * np.sin(2 * np.pi * 112.0 * t + rng.uniform(0, 6.28)) + 0.35 * np.sin(2 * np.pi * 168.0 * t)
    # Bahce / koridor kaynakli dis konusma modülasyonu (350-1400 Hz)
    syllables = 0.45 + 0.55 * np.abs(np.sin(2 * np.pi * 3.2 * t + 0.4)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.9 * t))
    chatter = _bandnoise(rng, n, 350, 1400, 3) * syllables
    # Uzak kisa korna (1.5-1.9 sn ve 3.1-3.4 sn)
    horn_env = np.zeros(n)
    for a, b in ((1.5, 1.85), (3.1, 3.4)):
        horn_env[(t >= a) & (t < b)] = 1.0
    w = np.hanning(120)
    horn_env = np.convolve(horn_env, w / w.sum(), mode="same")
    horn = horn_env * (np.sin(2 * np.pi * 1950.0 * t) + 0.6 * np.sin(2 * np.pi * 2450.0 * t))
    return _normalize(rumble + bus + 0.42 * chatter + 0.28 * horn)


SYNTH = {
    "exam_classroom": synth_exam_classroom,
    "traffic_rumble": synth_traffic_rumble,
    "cabin_hvac": synth_cabin_hvac,
    "high_freq_horn": synth_high_freq_horn,
    "ambulance_siren": synth_ambulance_siren,
    "mixed_city": synth_mixed_city,
}


def generate_scenario(name: str, seed: int = 7) -> np.ndarray:
    if name not in SYNTH:
        raise ValueError(f"Bilinmeyen senaryo: {name}")
    return SYNTH[name](np.random.default_rng(seed + 1000))


# --------------------------------------------------------------------------------------
# Siren dedektoru (nedensel, blok tabanli)
# --------------------------------------------------------------------------------------
def detect_siren(x: np.ndarray) -> dict[str, Any]:
    """650-1600 Hz bandinda tonal + periyodik taramali (modulasyonlu) tepe arar."""
    nfft, hop, window_blocks, hold_blocks = 512, 256, 40, 50
    n = len(x)
    mask = np.zeros(n, dtype=bool)
    out = {"detected": False, "first_detect_ms": None, "mask": mask, "peak_freq_range_hz": 0.0}
    if n < nfft * 6:
        return out
    frames = np.lib.stride_tricks.sliding_window_view(x, nfft)[::hop] * np.hanning(nfft)
    spec = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    freqs = np.fft.rfftfreq(nfft, 1.0 / FS)
    lo = int(np.searchsorted(freqs, 150.0))
    peak = np.argmax(spec[:, lo:], axis=1) + lo
    total = spec.sum(axis=1) + 1e-20
    tonal = np.array([spec[i, max(0, p - 3): p + 4].sum() / total[i] for i, p in enumerate(peak)])
    fpk = freqs[peak]
    ok = (fpk >= 600.0) & (fpk <= 1700.0) & (tonal > 0.30) & (total > 1e-3 * total.max())
    nb = len(ok)
    hits = np.zeros(nb, dtype=bool)
    best_range = 0.0
    for t in range(window_blocks - 1, nb):
        sl = slice(t - window_blocks + 1, t + 1)
        okw = ok[sl]
        if okw.mean() >= 0.7:
            fw = fpk[sl][okw]
            rng_hz = float(np.percentile(fw, 95) - np.percentile(fw, 5))
            best_range = max(best_range, rng_hz)
            if rng_hz >= 120.0:
                hits[t] = True
    active = np.zeros(nb, dtype=bool)
    until = -1
    for t in range(nb):
        if hits[t]:
            until = t + hold_blocks
        active[t] = t <= until
    for t in range(nb):
        if active[t]:
            s = t * hop + nfft
            e = n if t == nb - 1 else s + hop
            mask[s:e] = True
    if hits.any():
        out["detected"] = True
        out["first_detect_ms"] = float((int(np.argmax(hits)) * hop + nfft) / FS * 1000.0)
    out["peak_freq_range_hz"] = best_range
    return out


# --------------------------------------------------------------------------------------
# FxNLMS cekirdegi
# --------------------------------------------------------------------------------------
_CONTROL_LP = butter(2, 1000.0, btype="low", fs=FS, output="sos")
_CONTROL_LP_EXAM = butter(2, 1250.0, btype="low", fs=FS, output="sos")
_OUT_LP = butter(4, 900.0, btype="low", fs=FS, output="sos")
_OUT_LP_EXAM = butter(4, 1050.0, btype="low", fs=FS, output="sos")
_FB_GAIN = 0.5
_LEAK = 1.0 - 2e-4  # sizinti (leaky) FxNLMS: erisilemeyen bantta agirlik sisme/gurultu artisini sinirlar
_FB_TAPS = 32


def _feedback_kernel() -> np.ndarray:
    a = float(np.exp(-2 * np.pi * 600.0 / FS))
    k = (1 - a) * a ** np.arange(_FB_TAPS)
    return k / k.sum()


def _fxnlms_loop(
    x_ref: np.ndarray,
    d: np.ndarray,
    s_true: np.ndarray,
    s_hat: np.ndarray,
    L: int,
    mu: float,
    hybrid: bool,
    bypass_mask: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, bool]:
    """Ornek bazli FxNLMS (+ IMC geri besleme). Donus: (y, e, w, diverged)."""
    N = len(x_ref)
    fx = lfilter(s_hat, [1.0], x_ref)
    xp = np.concatenate([np.zeros(L), x_ref])
    fp = np.concatenate([np.zeros(L), fx])
    Ls, Lh, Lk = len(s_true), len(s_hat), _FB_TAPS
    yp = np.zeros(N + Ls)
    ypf = np.zeros(N + Lh)
    dhp = np.zeros(N + Lk)
    s_rev = s_true[::-1].copy()
    sh_rev = s_hat[::-1].copy()
    k_rev = _feedback_kernel()[::-1].copy()
    w = np.zeros(L)
    y_out = np.zeros(N)
    e_out = np.zeros(N)
    eps = 1e-8
    diverged = False
    dot = np.dot
    for n in range(N):
        fw = fp[n + 1: n + L + 1]
        if bypass_mask[n]:
            y = 0.0
            y_fb = 0.0
        else:
            y_ff = float(dot(w, xp[n + 1: n + L + 1]))
            y_fb = -_FB_GAIN * float(dot(k_rev, dhp[n: n + Lk])) if hybrid else 0.0
            y = y_ff + y_fb
            if y > 2.0:
                y = 2.0
            elif y < -2.0:
                y = -2.0
        yp[n + Ls] = y
        ypf[n + Lh] = y_fb
        en = d[n] + float(dot(s_rev, yp[n + 1: n + Ls + 1]))
        dh = en - float(dot(sh_rev, ypf[n + 1: n + Lh + 1])) if hybrid else en
        dhp[n + Lk] = dh
        if not bypass_mask[n]:
            if abs(en) > 20.0 or abs(dh) > 20.0:
                diverged = True
                w[:] = 0.0
            else:
                w *= _LEAK
                w -= (mu * dh / (float(dot(fw, fw)) + eps)) * fw
        y_out[n] = y
        e_out[n] = en
    return y_out, e_out, w, diverged


def _rotate_phase(y: np.ndarray, phi_deg: float) -> np.ndarray:
    if phi_deg <= 1e-9:
        return y
    phi = np.deg2rad(phi_deg)
    a = hilbert(y)
    return np.real(a * np.exp(1j * phi))


# --------------------------------------------------------------------------------------
# Spektral olcumler
# --------------------------------------------------------------------------------------
def _psd(sig: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    seg = sig[len(sig) // 2:]
    nper = min(2048, len(seg))
    f, p = welch(seg, FS, nperseg=nper, noverlap=nper // 2)
    return f, p


def _band_power(f: np.ndarray, p: np.ndarray, lo: float, hi: float) -> float:
    m = (f >= lo) & (f < hi)
    return float(np.sum(p[m]) * (f[1] - f[0]))


def _red_db(pa: float, pb: float) -> float:
    return float(10.0 * np.log10((pa + 1e-20) / (pb + 1e-20)))


def _wav_b64(sig: np.ndarray, gain: float) -> str:
    pcm = np.clip(sig * gain, -1.0, 1.0)
    buf = io.BytesIO()
    wavfile.write(buf, FS, (pcm * 32767.0).astype(np.int16))
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _r(a: np.ndarray, nd: int = 5) -> list[float]:
    return np.round(np.asarray(a, dtype=np.float64), nd).tolist()


# --------------------------------------------------------------------------------------
# Ana calistirici
# --------------------------------------------------------------------------------------
def run_anc(x_in: np.ndarray, params: AncParams, scenario: str | None = None, label: str | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    p = params.validated()
    rng = np.random.default_rng(p.seed)
    x = _normalize(x_in)
    N = len(x)
    x_ref = x + rng.standard_normal(N) * 1e-3  # referans mikrofon oz-gurultusu (~ -60 dBFS)

    # Birincil yol: kulak yastigi (koherans kayipli gercekci dagnik alan)
    d_pass = lfilter(PRIMARY_PATH, [1.0], _jitter(x, rng))[:N]
    s_true = build_secondary_true(p.delay_ms)

    det = detect_siren(x_ref)
    uses_anc = p.mode in ("feedforward_fxlms", "hybrid")
    bypass_active = bool(det["detected"] and p.siren_bypass_enabled and uses_anc)
    mask = det["mask"] if bypass_active else np.zeros(N, dtype=bool)

    diverged = False
    mu_eff = p.step_size
    if uses_anc:
        s_hat = identify_secondary(s_true, rng)
        # DSP kontrol bandi: normal modda ~1 kHz, sinav modunda dis konusmayi da kapsamak icin ~1.25 kHz
        ctrl_lp = _CONTROL_LP_EXAM if p.exam_mode else _CONTROL_LP
        out_lp = _OUT_LP_EXAM if p.exam_mode else _OUT_LP
        x_ctrl = sosfilt(ctrl_lp, x_ref)
        # Kararlilik korumasi: gecikmeli FxLMS icin mu < ~ pi / (2D+1)
        d_samples = _group_delay_ms(s_true) * FS / 1000.0
        mu_eff = float(min(p.step_size, 0.8 * np.pi / (2.0 * d_samples + 1.0)))
        y, e_loop, _w, diverged = _fxnlms_loop(
            x_ctrl, d_pass, s_true, s_hat, p.filter_length, mu_eff, p.mode == "hybrid", mask
        )
        # Cikis bandi sinirlama (sifir fazli crossover): kontrol bandi ustunde (1-4 kHz) tiz sizintisini onler
        y_clean = sosfiltfilt(out_lp, y)
        y_rot = _rotate_phase(y_clean, p.phase_error_deg)
        y_rot = np.where(mask, 0.0, y_rot)
        anti_ear = lfilter(s_true, [1.0], y_rot)[:N]
        ear = d_pass + anti_ear
        noise_ear = d_pass
        status = "bypass" if bypass_active and mask.any() else "active"
    elif p.mode == "passive":
        y_rot = np.zeros(N)
        anti_ear = np.zeros(N)
        ear = d_pass
        noise_ear = d_pass
        e_loop = d_pass
        status = "passive"
    else:
        y_rot = np.zeros(N)
        anti_ear = np.zeros(N)
        ear = x.copy()
        noise_ear = x
        e_loop = x
        status = "off"

    # --- dB seviyeleri (gercek RMS, kararli durum) ---
    lv = {
        "original": _db(x),
        "reference_mic": _db(x_ref),
        "passive": _db(d_pass),
        "antinoise": _db(y_rot),
        "antinoise_at_ear": _db(anti_ear),
        "cancelled": _db(ear),
    }
    reduction_total = lv["original"] - lv["cancelled"]
    reduction_anc = lv["passive"] - lv["cancelled"] if uses_anc else 0.0

    # --- spektrum ---
    f, p_orig = _psd(x)
    _, p_pass = _psd(d_pass)
    _, p_anc = _psd(ear)
    band_total, band_anc, band_pass = {}, {}, {}
    for k, (lo, hi) in BANDS.items():
        po, pp, pa = _band_power(f, p_orig, lo, hi), _band_power(f, p_pass, lo, hi), _band_power(f, p_anc, lo, hi)
        band_total[k] = round(_red_db(po, pa), 2)
        band_anc[k] = round(_red_db(pp, pa), 2) if uses_anc else 0.0
        band_pass[k] = round(_red_db(po, pp), 2)
    grid = np.geomspace(50.0, 4000.0, 180)

    def sp(pxx: np.ndarray) -> np.ndarray:
        return np.maximum(10.0 * np.log10(np.interp(grid, f, pxx) + 1e-14), -140.0)

    spectrum = {
        "freq_hz": _r(grid, 1),
        "original_db": _r(sp(p_orig), 2),
        "passive_db": _r(sp(p_pass), 2),
        "anc_db": _r(sp(p_anc), 2),
    }
    fm = f >= 50.0
    dominant = float(f[fm][int(np.argmax(p_orig[fm]))]) if np.any(fm) else 0.0

    # --- dalga formu (kulak zari, kararli durumdan ~18 ms) ---
    wlen = 288
    lo_i, hi_i = int(0.55 * N), int(0.90 * N) - wlen
    if hi_i <= lo_i:
        lo_i, hi_i = 0, max(1, N - wlen)
    cs = np.concatenate([[0.0], np.cumsum(noise_ear ** 2)])
    cand = np.arange(lo_i, hi_i)
    energy = cs[cand + wlen] - cs[cand]
    s0 = int(cand[int(np.argmax(energy))])
    sl = slice(s0, s0 + wlen)
    waveform = {
        "domain": "ear",
        "t_ms": _r(np.arange(wlen) / FS * 1000.0, 3),
        "noise": _r(noise_ear[sl]),
        "antinoise": _r(anti_ear[sl]),
        "resultant": _r(ear[sl]),
    }

    # --- yakinsama egrisi: ilk 2 sn, 50 ms'lik <=40 blok ---
    blk = int(0.05 * FS)
    nblk = int(min(40, N // blk))
    conv = []
    for i in range(nblk):
        a, b = i * blk, (i + 1) * blk
        conv.append(
            {
                "t_ms": round((a + blk / 2) / FS * 1000.0, 1),
                "residual_db": round(float(20 * np.log10(_rms(e_loop[a:b]) + 1e-9)), 2),
                "disturbance_db": round(float(20 * np.log10(_rms(noise_ear[a:b]) + 1e-9)), 2),
            }
        )
    # ince cozunurluklu (10 ms) yakinsama suresi
    b10 = int(0.01 * FS)
    nb10 = min(200, N // b10)
    att = np.array(
        [
            20 * np.log10(_rms(noise_ear[i * b10:(i + 1) * b10]) + 1e-9) - 20 * np.log10(_rms(e_loop[i * b10:(i + 1) * b10]) + 1e-9)
            for i in range(nb10)
        ]
    )
    conv_ms = None
    if uses_anc and nb10 > 20:
        steady = float(np.median(att[nb10 // 2:]))
        if steady > 3.0:
            sm = np.convolve(att, np.ones(3) / 3, mode="same")
            hit = np.where(sm >= steady - 3.0)[0]
            conv_ms = float(hit[0] * 10 + 5) if len(hit) else None

    # --- nedensellik ---
    prim_ms = _group_delay_ms(PRIMARY_PATH)
    sec_ms = _group_delay_ms(s_true)
    causality = {
        "primary_delay_ms": round(prim_ms, 3),
        "secondary_delay_ms": round(sec_ms, 3),
        "dsp_delay_ms": round(p.delay_ms, 3),
        "causal": bool(sec_ms <= prim_ms),
        "margin_ms": round(prim_ms - sec_ms, 3),
    }

    # --- WAV ciktilari (ortak kazanc: gorece seviye korunur) ---
    peak = max(float(np.max(np.abs(a))) for a in (x, y_rot, ear)) + 1e-9
    gain = 0.9 / peak
    bypass_info = {
        "siren_detected": bool(det["detected"]),
        "bypass_enabled": p.siren_bypass_enabled,
        "bypass_triggered": bool(bypass_active and mask.any()),
        "first_detect_ms": det["first_detect_ms"],
        "bypassed_fraction": round(float(mask.mean()), 3),
        "peak_freq_range_hz": round(float(det["peak_freq_range_hz"]), 1),
    }
    chain = {
        "status": status,
        "external_noise_db": round(lv["original"], 2),
        "reference_mic_db": round(lv["reference_mic"], 2),
        "dsp_output_db": round(lv["antinoise"], 2) if uses_anc else None,
        "speaker_at_ear_db": round(lv["antinoise_at_ear"], 2) if uses_anc else None,
        "ear_cavity_db": round(lv["cancelled"], 2),
        "error_mic_db": round(lv["cancelled"], 2),
        "dsp_delay_ms": round(p.delay_ms, 3),
        "secondary_path_delay_ms": round(sec_ms, 3),
        "primary_path_delay_ms": round(prim_ms, 3),
    }
    payload = {
        "scenario": scenario,
        "scenario_label": label or (SCENARIOS.get(scenario or "", {}).get("name") if scenario else None),
        "mode": p.mode,
        "params": {**asdict(p), "step_size_effective": round(mu_eff, 4)},
        "duration_s": round(N / FS, 2),
        "dominant_frequency_hz": round(dominant, 1),
        "levels_dbfs": {k: round(v, 2) for k, v in lv.items()},
        "reduction_db": {"total_vs_original": round(reduction_total, 2), "anc_only_vs_passive": round(reduction_anc, 2)},
        "band_reduction_db": band_total,
        "band_reduction_anc_only_db": band_anc,
        "band_reduction_passive_db": band_pass,
        "bypass": bypass_info,
        "causality": causality,
        "convergence_time_ms": conv_ms,
        "diverged": bool(diverged),
    }
    result = {
        "fs": FS,
        "scenario": scenario,
        "mode": p.mode,
        "dominant_freq_hz": round(dominant, 1),
        "params": {**asdict(p), "step_size_effective": round(mu_eff, 4)},
        "original_wav_b64": _wav_b64(x, gain),
        "antinoise_wav_b64": _wav_b64(y_rot, gain),
        "cancelled_wav_b64": _wav_b64(ear, gain),
        "passive_wav_b64": _wav_b64(d_pass, gain),
        "levels_dbfs": payload["levels_dbfs"],
        "reduction_db": payload["reduction_db"],
        "band_reduction_db": band_total,
        "band_reduction_anc_only_db": band_anc,
        "band_reduction_passive_db": band_pass,
        "waveform": waveform,
        "convergence": conv,
        "convergence_time_ms": conv_ms,
        "fft_spectrum": {**spectrum, "band_reduction_db": band_total, "band_reduction_anc_only_db": band_anc},
        "chain": chain,
        "bypass": bypass_info,
        "causality": causality,
        "diverged": bool(diverged),
        "analysis_payload": payload,
        "commentary": explain_payload(payload),
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
    }
    return result


def run_scenario(name: str, params: AncParams) -> dict[str, Any]:
    p = params.validated()
    return run_anc(generate_scenario(name, p.seed), p, scenario=name)


# --------------------------------------------------------------------------------------
# Ses dosyasi cozme (WAV -> mono 16 kHz)
# --------------------------------------------------------------------------------------
def decode_wav_bytes(data: bytes) -> np.ndarray:
    try:
        sr, arr = wavfile.read(io.BytesIO(data))
        arr = np.asarray(arr)
        if arr.dtype == np.int16:
            x = arr.astype(np.float64) / 32768.0
        elif arr.dtype == np.int32:
            x = arr.astype(np.float64) / 2147483648.0
        elif arr.dtype == np.uint8:
            x = (arr.astype(np.float64) - 128.0) / 128.0
        else:
            x = arr.astype(np.float64)
    except Exception:
        try:
            with wave.open(io.BytesIO(data), "rb") as wf:
                sr, ch, sw = wf.getframerate(), wf.getnchannels(), wf.getsampwidth()
                raw = wf.readframes(wf.getnframes())
            if sw != 3:
                raise ValueError("desteklenmeyen WAV biçimi")
            b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
            v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
            v = np.where(v >= 1 << 23, v - (1 << 24), v)
            x = v.astype(np.float64) / (1 << 23)
            if ch > 1:
                x = x[: len(x) // ch * ch].reshape(-1, ch)
        except Exception as exc:
            raise ValueError("Geçerli bir .wav dosyası okunamadı (PCM 8/16/24/32-bit veya float).") from exc
    if x.ndim > 1:
        x = x.mean(axis=1)
    if sr != FS:
        g = int(np.gcd(int(sr), FS))
        x = resample_poly(x, FS // g, int(sr) // g)
    n = len(x)
    if n < MIN_UPLOAD_SECONDS * FS:
        raise ValueError(f"Ses çok kısa (en az {MIN_UPLOAD_SECONDS} sn gerekli).")
    if _rms(x) < 1e-6:
        raise ValueError("Ses kaydı sessiz görünüyor.")
    return x[: int(MAX_UPLOAD_SECONDS * FS)]


# --------------------------------------------------------------------------------------
# Deterministik bilimsel yorum
# --------------------------------------------------------------------------------------
_MODE_TR = {
    "off": "Kapalı (açık pencere / kontrolsüz)",
    "passive": "Yalnızca pasif yalıtım (çift cam / cephe)",
    "feedforward_fxlms": "Feedforward FxNLMS",
    "hybrid": "Hibrit Pencere ANC (pasif + feedforward + feedback)",
}


def explain_payload(pl: dict[str, Any]) -> dict[str, Any]:
    mode = pl.get("mode", "hybrid")
    lv = pl.get("levels_dbfs", {})
    red = pl.get("reduction_db", {})
    bands = pl.get("band_reduction_anc_only_db", {})
    bt = pl.get("band_reduction_db", {})
    params = pl.get("params", {})
    caus = pl.get("causality", {})
    byp = pl.get("bypass", {})
    dom = float(pl.get("dominant_frequency_hz") or 0.0)
    exam = bool(params.get("exam_mode", True))
    bullets: list[str] = []
    paras: list[str] = []

    head = (
        f"Mod: {_MODE_TR.get(mode, mode)}{' • Sınav Modu (Maksimum İzolasyon)' if exam else ''}. "
        f"Dış ortam gürültüsü {lv.get('original', 0):.1f} dBFS iken sınıf içi dinleme bölgesi "
        f"{lv.get('cancelled', 0):.1f} dBFS ölçüldü (toplam azalma {red.get('total_vs_original', 0):.1f} dB"
    )
    if mode in ("feedforward_fxlms", "hybrid"):
        head += f"; bunun {red.get('anc_only_vs_passive', 0):.1f} dB'i yalnızca aktif Pencere ANC katkısıdır)."
    else:
        head += ")."
    paras.append(head)

    if mode in ("feedforward_fxlms", "hybrid"):
        lo, mi, hi = (bands.get(k, 0.0) for k in ("low_80_400hz_db", "mid_400_1000hz_db", "high_1000_4000hz_db"))
        bullets.append(f"80–400 Hz: ANC katkısı {lo:.1f} dB (toplam {bt.get('low_80_400hz_db', 0):.1f} dB)")
        bullets.append(f"400–1000 Hz: ANC katkısı {mi:.1f} dB (toplam {bt.get('mid_400_1000hz_db', 0):.1f} dB)")
        bullets.append(f"1–4 kHz: ANC katkısı {hi:.1f} dB (toplam {bt.get('high_1000_4000hz_db', 0):.1f} dB)")
        if lo - hi >= 6.0:
            paras.append(
                "Düşük frekanslarda sönümleme belirgin biçimde daha yüksek: uzun dalga boyu (80–400 Hz için yaklaşık "
                "0,9–4,3 m) pencere açıklığında ve sınıf içinde tutarlı bir ters faz alanı kurmayı kolaylaştırır; ayrıca "
                "çift cam/cephe bu bölgede pasif olarak zayıf olduğundan aktif kontrol asıl kazancı sağlar."
            )
        elif hi >= lo - 2.0 and mode != "off":
            paras.append("Bu girişte yüksek ve düşük bant sönümlemesi birbirine yakın; sinyal baskın olarak dar bantlı ve öngörülebilir olabilir.")
        if hi < 6.0:
            paras.append(
                "1 kHz üzerinde aktif sönümleme sınırlı: dalga boyu kısaldıkça (1–4 kHz için 8,6–34 cm) küçük bir zaman/konum "
                "sapması bile ters fazı bozar (koherans kaybı ≈ 2πfΔ) ve ani kornalarda adaptif filtre yakınsayamadan olay biter. "
                "Bu bölgede asıl koruma çift cam ve pencere contasının pasif yalıtımıdır (pasif katkı: "
                f"{pl.get('band_reduction_passive_db', {}).get('high_1000_4000hz_db', 0):.1f} dB); çıkış bandı sınırlamasıyla "
                "tiz frekanslarda gereksiz ses artışı önlenir."
            )
    elif mode == "passive":
        bullets.append(
            f"Pasif yalıtım katkısı: düşük {pl.get('band_reduction_passive_db', {}).get('low_80_400hz_db', 0):.1f} dB, "
            f"yüksek {pl.get('band_reduction_passive_db', {}).get('high_1000_4000hz_db', 0):.1f} dB"
        )
        paras.append("Çift cam ve cephe yalıtımı düşük frekansta zayıf, yüksek frekansta güçlü zayıflatma yapar; bu yüzden sınav sınıfında trafik uğultusunu kesmek için aktif Pencere ANC'ye ihtiyaç vardır.")
    else:
        paras.append("ANC ve yalıtım kapalı (açık pencere): sınıf içi ses, dış gürültüyle aynıdır (referans ölçüm).")

    if dom > 0:
        wl = SOUND_SPEED / dom
        bullets.append(f"Baskın frekans ≈ {dom:.0f} Hz → dalga boyu ≈ {wl:.2f} m")

    if params.get("delay_ms", 0) > 0 or not caus.get("causal", True):
        paras.append(
            f"Nedensellik: birincil yol gecikmesi {caus.get('primary_delay_ms', 0):.2f} ms, ikincil yol gecikmesi "
            f"{caus.get('secondary_delay_ms', 0):.2f} ms (DSP ek gecikmesi {caus.get('dsp_delay_ms', 0):.2f} ms). "
            + ("Gecikme payı negatif: anti-gürültü gürültüden sonra üretiliyor; özellikle yüksek frekansta iptal bozulur."
               if not caus.get("causal", True) else "Gecikme payı pozitif: sistem nedensel.")
        )
    phi = float(params.get("phase_error_deg", 0.0))
    if phi > 0:
        resid = abs(1 - np.exp(1j * np.deg2rad(phi)))
        paras.append(
            f"Faz sapması {phi:.0f}°: ideal (tam ters faz) bir iptalde kalan genlik oranı |1 − e^(jφ)| = {resid:.2f} "
            f"({20 * np.log10(resid + 1e-9):+.1f} dB). 60° üzerinde kazanç hızla kaybolur, 120° ve üzerinde ses azalmak yerine "
            "artar (yapıcı girişim)."
        )
    if byp.get("siren_detected"):
        if byp.get("bypass_triggered"):
            paras.append(
                f"Siren dedektörü 650–1600 Hz bandında periyodik tarama algıladı (≈{byp.get('first_detect_ms', 0):.0f} ms): "
                "anti-gürültü çıkışı sıfırlandı (bypass); acil durum sesi maskelenmeden kulağa ulaşır."
            )
        elif not byp.get("bypass_enabled"):
            paras.append("UYARI: Siren algılandı ancak bypass kapalı; ANC acil durum sesini maskeleyebilir.")
        else:
            paras.append("Siren algılandı; seçili modda aktif ANC olmadığından bypass gerekmedi.")
    ct = pl.get("convergence_time_ms")
    if ct is not None:
        bullets.append(f"Adaptif filtre yakınsama süresi ≈ {ct:.0f} ms (L={params.get('filter_length')}, μ={params.get('step_size')})")
    if pl.get("diverged"):
        paras.append("Uyarı: adaptif filtre kararsızlaştı ve sıfırlandı; adım boyutunu veya gecikmeyi azaltın.")
    return {"source": "deterministic", "text": "\n\n".join(paras), "paragraphs": paras, "bullets": bullets}


