from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from backend.planner import CASE, Scenario, describe_case, replan

app = FastAPI(title="Северный завоз — Яна", version="1.0")


@app.get("/api/case")
def get_case():
    return describe_case()


@app.get("/api/plan")
def get_plan(as_of: date | None = None, scenario: Scenario = "base"):
    decision_date = as_of or date.fromisoformat(CASE["default_date"])
    if decision_date.isoformat() not in CASE["decision_dates"]:
        raise HTTPException(
            status_code=422,
            detail=f"Доступные даты срезов: {', '.join(CASE['decision_dates'])}.",
        )
    return replan(decision_date, scenario)


frontend = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if frontend.is_dir():
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
