"""SESKOR 2.0 ANC motoru otomatik doğrulama testi.  Çalıştır:  python backend/test_anc_engine.py"""
from __future__ import annotations

import sys
import time

import anc_engine as eng

FAILS: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    print(f"  [{'OK ' if cond else 'FAIL'}] {name} {detail}")
    if not cond:
        FAILS.append(name)


def run(sc: str, **kw):
    t = time.perf_counter()
    r = eng.run_scenario(sc, eng.AncParams(**kw))
    print(f"\n== {sc} / {kw.get('mode', 'hybrid')}  ({time.perf_counter() - t:.1f} s)")
    print("   band(ANC-only dB):", r["band_reduction_anc_only_db"])
    print("   band(total dB)   :", r["band_reduction_db"])
    print("   levels dBFS      :", r["levels_dbfs"])
    print("   conv ms:", r["convergence_time_ms"], " bypass:", r["bypass"]["bypass_triggered"], " causal:", r["causality"]["causal"])
    return r


def main() -> int:
    exam = run("exam_classroom", mode="hybrid")
    traffic = run("traffic_rumble", mode="hybrid")
    traffic_ff = run("traffic_rumble", mode="feedforward_fxlms")
    hvac = run("cabin_hvac", mode="hybrid")
    horn = run("high_freq_horn", mode="hybrid")
    siren = run("ambulance_siren", mode="hybrid")
    siren_off = run("ambulance_siren", mode="hybrid", siren_bypass_enabled=False)
    city = run("mixed_city", mode="hybrid")
    delayed = run("traffic_rumble", mode="feedforward_fxlms", delay_ms=3.0)
    phase180 = run("traffic_rumble", mode="feedforward_fxlms", phase_error_deg=180.0)
    passive = run("traffic_rumble", mode="passive")
    off = run("traffic_rumble", mode="off")

    print("\n--- Doğrulamalar ---")
    lo = "low_80_400hz_db"
    hi = "high_1000_4000hz_db"
    check("exam_classroom: düşük bant ANC sönümü >= 12 dB", exam["band_reduction_anc_only_db"][lo] >= 12.0, f"{exam['band_reduction_anc_only_db'][lo]}")
    check("exam_classroom: yüksek bantta waterbed artışı yok (>= -1 dB)", exam["band_reduction_anc_only_db"][hi] >= -1.0, f"{exam['band_reduction_anc_only_db'][hi]}")
    check("traffic_rumble: düşük bant ANC sönümü >= 12 dB (hibrit)", traffic["band_reduction_anc_only_db"][lo] >= 12.0, f"{traffic['band_reduction_anc_only_db'][lo]}")
    check("traffic_rumble: yüksek bantta waterbed artışı yok (>= -1 dB)", traffic["band_reduction_anc_only_db"][hi] >= -1.0, f"{traffic['band_reduction_anc_only_db'][hi]}")
    check("traffic_rumble: düşük bant ANC sönümü >= 12 dB (feedforward)", traffic_ff["band_reduction_anc_only_db"][lo] >= 12.0, f"{traffic_ff['band_reduction_anc_only_db'][lo]}")
    check("cabin_hvac: düşük bant ANC sönümü >= 15 dB", hvac["band_reduction_anc_only_db"][lo] >= 15.0, f"{hvac['band_reduction_anc_only_db'][lo]}")
    check("hibrit >= feedforward (trafik, düşük bant)", traffic["band_reduction_anc_only_db"][lo] >= traffic_ff["band_reduction_anc_only_db"][lo] - 0.5)
    check("high_freq_horn: yüksek bant ANC sönümü, düşük bant senaryolarından >= 8 dB zayıf",
          horn["band_reduction_anc_only_db"][hi] <= traffic["band_reduction_anc_only_db"][lo] - 8.0,
          f"horn_hi={horn['band_reduction_anc_only_db'][hi]} traffic_lo={traffic['band_reduction_anc_only_db'][lo]}")
    check("high_freq_horn: yüksek bant ANC sönümü < 8 dB", horn["band_reduction_anc_only_db"][hi] < 8.0)
    check("high_freq_horn: pasif yalıtım yüksek bantta > 15 dB", horn["band_reduction_passive_db"][hi] > 15.0, f"{horn['band_reduction_passive_db'][hi]}")
    check("ambulance_siren: bypass_triggered == True", siren["bypass"]["bypass_triggered"] is True)
    check("ambulance_siren (bypass kapalı): bypass_triggered == False", siren_off["bypass"]["bypass_triggered"] is False)
    check("traffic_rumble: bypass tetiklenmez", traffic["bypass"]["bypass_triggered"] is False)
    check("high_freq_horn: bypass tetiklenmez", horn["bypass"]["bypass_triggered"] is False)
    check("cabin_hvac / mixed_city: bypass tetiklenmez", not hvac["bypass"]["siren_detected"] and not city["bypass"]["siren_detected"])
    check("gecikme 3 ms: ANC düşük bant kazancı azalır", delayed["band_reduction_anc_only_db"][lo] < traffic_ff["band_reduction_anc_only_db"][lo] - 1.0,
          f"{delayed['band_reduction_anc_only_db'][lo]} < {traffic_ff['band_reduction_anc_only_db'][lo]}")
    check("faz sapması 180°: kulak içi seviye pasiften yüksek (yapıcı girişim)", phase180["levels_dbfs"]["cancelled"] > phase180["levels_dbfs"]["passive"] + 3.0,
          f"{phase180['levels_dbfs']['cancelled']} vs {phase180['levels_dbfs']['passive']}")
    check("off modunda kulak içi == dış gürültü", abs(off["levels_dbfs"]["cancelled"] - off["levels_dbfs"]["original"]) < 0.01)
    check("passive modunda ANC katkısı == 0", passive["reduction_db"]["anc_only_vs_passive"] == 0.0)
    for name, r in (("exam", exam), ("traffic", traffic), ("hvac", hvac), ("horn", horn), ("siren", siren), ("city", city)):
        check(f"{name}: diverged == False", r["diverged"] is False)
        check(f"{name}: dominant_freq_hz > 0", isinstance(r.get("dominant_freq_hz"), (int, float)) and r["dominant_freq_hz"] > 0, f"{r.get('dominant_freq_hz')} Hz")
        check(f"{name}: waveform ~288 nokta, 3 kanal", len(r["waveform"]["noise"]) == len(r["waveform"]["antinoise"]) == len(r["waveform"]["resultant"]) == 288)
        check(f"{name}: yakınsama 20-40 blok", 20 <= len(r["convergence"]) <= 40)
        check(f"{name}: 3 wav + fft", all(r[k] for k in ("original_wav_b64", "antinoise_wav_b64", "cancelled_wav_b64")) and len(r["fft_spectrum"]["freq_hz"]) > 100)

    print()
    if FAILS:
        print(f"BAŞARISIZ ({len(FAILS)}): {FAILS}")
        return 1
    print("TÜM TESTLER BAŞARILI")
    return 0


if __name__ == "__main__":
    sys.exit(main())
