"""SESKOR 2.0 - FastAPI arka uç: gerçek FxNLMS Sınıf / Pencere ANC motoru."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Literal

import anc_engine as eng
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="SESKOR 2.0 ANC API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ScenarioName = Literal["exam_classroom", "traffic_rumble", "cabin_hvac", "high_freq_horn", "ambulance_siren", "mixed_city"]
ModeName = Literal["off", "passive", "feedforward_fxlms", "hybrid"]
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


class SimulateRequest(BaseModel):
    scenario: ScenarioName = "exam_classroom"
    mode: ModeName = "hybrid"
    filter_length: int = Field(64, ge=16, le=128)
    step_size: float = Field(0.08, ge=0.005, le=0.3)
    delay_ms: float = Field(0.0, ge=0.0, le=5.0)
    phase_error_deg: float = Field(0.0, ge=0.0, le=180.0)
    siren_bypass_enabled: bool = True
    exam_mode: bool = True
    seed: int = 7


class ExplainRequest(BaseModel):
    analysis_payload: dict[str, Any]


def _params(**kw: Any) -> eng.AncParams:
    return eng.AncParams(**kw).validated()


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "dsp_engine_ready": True,
        "engine": "FxNLMS (sample-by-sample, numpy)",
        "sample_rate": eng.FS,
        "modes": list(eng.MODES),
        "scenarios": list(eng.SCENARIOS.keys()),
        "ollama_configured": bool(os.environ.get("OLLAMA_URL")),
    }


@app.get("/api/anc/scenarios")
def scenarios() -> dict[str, Any]:
    return {
        "duration_s": eng.DURATION_S,
        "sample_rate": eng.FS,
        "scenarios": [{"id": k, **v} for k, v in eng.SCENARIOS.items()],
    }


@app.post("/api/anc/simulate")
def simulate(req: SimulateRequest) -> dict[str, Any]:
    p = _params(
        mode=req.mode,
        filter_length=req.filter_length,
        step_size=req.step_size,
        delay_ms=req.delay_ms,
        phase_error_deg=req.phase_error_deg,
        siren_bypass_enabled=req.siren_bypass_enabled,
        exam_mode=req.exam_mode,
        seed=req.seed,
    )
    return eng.run_scenario(req.scenario, p)


@app.post("/api/anc/process-audio")
async def process_audio(
    file: UploadFile = File(...),
    mode: ModeName = Form("hybrid"),
    filter_length: int = Form(64, ge=16, le=128),
    step_size: float = Form(0.08, ge=0.005, le=0.3),
    delay_ms: float = Form(0.0, ge=0.0, le=5.0),
    phase_error_deg: float = Form(0.0, ge=0.0, le=180.0),
    siren_bypass_enabled: bool = Form(True),
    exam_mode: bool = Form(True),
    seed: int = Form(7),
) -> dict[str, Any]:
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Dosya çok büyük (en fazla 25 MB).")
    try:
        x = eng.decode_wav_bytes(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    p = _params(
        mode=mode,
        filter_length=filter_length,
        step_size=step_size,
        delay_ms=delay_ms,
        phase_error_deg=phase_error_deg,
        siren_bypass_enabled=siren_bypass_enabled,
        exam_mode=exam_mode,
        seed=seed,
    )
    label = file.filename or "yüklenen ses"
    return eng.run_anc(x, p, scenario=None, label=label)


def _ollama(payload: dict[str, Any], deterministic: dict[str, Any]) -> dict[str, Any] | None:
    url = os.environ.get("OLLAMA_URL")
    if not url:
        return None
    model = os.environ.get("OLLAMA_MODEL", "llama3.1")
    prompt = (
        "Sen bir akustik/sinyal işleme eğitmenisin. Aşağıdaki Sınıf / Pencere ANC deney sonuçlarını Türkçe, kısa ve bilimsel "
        "yorumla (hangi frekansta kaç dB azaldı, neden).\n\nVeri:\n"
        + json.dumps(payload, ensure_ascii=False)
        + "\n\nDeterministik özet:\n"
        + deterministic["text"]
    )
    body = json.dumps({"model": model, "prompt": prompt, "stream": False}).encode("utf-8")
    req = urllib.request.Request(url.rstrip("/") + "/api/generate", data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            out = json.loads(resp.read().decode("utf-8"))
        return {"source": "ollama", "model": model, "text": out.get("response", "").strip(), "bullets": deterministic["bullets"]}
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None


@app.post("/api/anc/explain")
def explain(req: ExplainRequest) -> dict[str, Any]:
    det = eng.explain_payload(req.analysis_payload)
    llm = _ollama(req.analysis_payload, det)
    if llm:
        return {**llm, "deterministic": det}
    return det
