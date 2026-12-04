import json
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

Scenario = Literal["base", "cautious"]

DATA = Path(__file__).parent / "data"
CASE = json.loads((DATA / "yana.json").read_text(encoding="utf-8"))
RIVER = json.loads((DATA / "yana-route.geojson").read_text(encoding="utf-8"))


@dataclass(frozen=True)
class Trip:
    route: Literal["river", "air"]
    transport: str
    departure: date
    arrival: date
    capacity_tons: int
    rub_per_ton: int
    reason: str


def describe_case():
    lower_yana, destination, yakutsk = CASE["locations"]
    return {
        "cargo_tons": CASE["cargo_tons"],
        "deadline": CASE["deadline"],
        "decision_dates": CASE["decision_dates"],
        "default_date": CASE["default_date"],
        "cautious_margin_cm": CASE["cautious_margin_cm"],
        "locations": [lower_yana, destination, yakutsk],
        "routes": {
            "river": RIVER,
            "air": {
                "type": "LineString",
                "coordinates": [yakutsk["coordinates"], destination["coordinates"]],
            },
        },
        "reported_delivery": CASE["reported_delivery"],
        "history": [
            {"date": day, "depth_cm": item["kuyginsky_cm"], "source": item["source"]}
            for day, item in CASE["snapshots"].items()
        ],
    }


def river_blocker(
    *,
    departure: date,
    arrival: date,
    as_of: date,
    depth_cm: int,
    required_cm: int,
    forecast_until: date,
    closed: bool,
) -> str | None:
    if departure < as_of:
        return "Плановая дата отправления уже прошла."
    if closed:
        return "Судоходная обстановка закрыта; речной рейс недоступен."
    if depth_cm < required_cm:
        return f"На маршруте доступно {depth_cm} см, для прохода нужно {required_cm} см."
    if arrival > forecast_until:
        return "Опубликованное окно прогноза не покрывает рейс целиком."
    return None


def replan(as_of: date, scenario: Scenario):
    snapshot = CASE["snapshots"][as_of.isoformat()]
    forecast_until = date.fromisoformat(snapshot["forecast_until"])
    deadline = date.fromisoformat(CASE["deadline"])
    demand = CASE["cargo_tons"]
    margin = CASE["cautious_margin_cm"] if scenario == "cautious" else 0
    depth = min(snapshot["kuyginsky_cm"], snapshot["downstream_cm"], snapshot["forecast_min_cm"])
    planning_depth = max(0, depth - margin)

    original_config = CASE["original"]
    original_departure = date.fromisoformat(original_config["departure"])
    original_arrival = original_departure + timedelta(days=original_config["days"])
    original_required = original_config["draft_cm"] + CASE["under_keel_cm"]
    original_blocker = river_blocker(
        departure=original_departure,
        arrival=original_arrival,
        as_of=as_of,
        depth_cm=planning_depth,
        required_cm=original_required,
        forecast_until=forecast_until,
        closed=snapshot["closed"],
    )
    options: list[Trip] = []
    if original_blocker is None:
        options.append(Trip(
            route="river",
            transport="Исходный сухогруз",
            departure=original_departure,
            arrival=original_arrival,
            capacity_tons=demand,
            rub_per_ton=original_config["rub_per_ton"],
            reason="Исходный рейс проходит по глубине и доступен в срок.",
        ))

    shallow = CASE["shallow_vessel"]
    shallow_arrival = as_of + timedelta(days=shallow["days"])
    shallow_required = shallow["draft_cm"] + CASE["under_keel_cm"]
    shallow_blocker = river_blocker(
        departure=as_of,
        arrival=shallow_arrival,
        as_of=as_of,
        depth_cm=planning_depth,
        required_cm=shallow_required,
        forecast_until=forecast_until,
        closed=snapshot["closed"],
    )
    if shallow_blocker is None:
        options.append(Trip(
            route="river",
            transport="Судно с малой осадкой",
            departure=as_of,
            arrival=shallow_arrival,
            capacity_tons=shallow["tons"],
            rub_per_ton=shallow["rub_per_ton"],
            reason=f"Требуется {shallow_required} см с запасом под днищем; расчётная глубина {planning_depth} см.",
        ))

    air = CASE["air_reserve"]
    for wait_days in air["dispatch_after_days"]:
        flight_day = as_of + timedelta(days=wait_days)
        options.append(Trip(
            route="air",
            transport="Резервный авиарейс",
            departure=flight_day,
            arrival=flight_day,
            capacity_tons=air["tons_per_flight"],
            rub_per_ton=air["rub_per_ton"],
            reason="Отдельный запас в Якутске; авиарейс обходит речной участок.",
        ))

    # One divisible cargo, independent slots and linear prices: use on-time
    # capacity first, then the least expensive capacity in each group.
    options.sort(key=lambda trip: (trip.arrival > deadline, trip.rub_per_ton, trip.arrival))
    remaining = demand
    selected = []
    for trip in options:
        if remaining == 0:
            break
        tons = min(remaining, trip.capacity_tons)
        selected.append({**asdict(trip), "tons": tons, "cost_rub": tons * trip.rub_per_ton})
        remaining -= tons

    on_time = sum(trip["tons"] for trip in selected if trip["arrival"] <= deadline)
    return {
        "as_of": as_of,
        "scenario": scenario,
        "conditions": {**snapshot, "planning_depth_cm": planning_depth, "margin_cm": margin},
        "original": {
            "departure": original_departure,
            "arrival": original_arrival,
            "required_depth_cm": original_required,
            "on_time_tons": demand if original_blocker is None and original_arrival <= deadline else 0,
            "feasible": original_blocker is None,
            "reason": original_blocker or "Исходный рейс укладывается в окно навигации.",
        },
        "proposal": {
            "on_time_tons": on_time,
            "late_tons": demand - remaining - on_time,
            "unassigned_tons": remaining,
            "cost_rub": sum(trip["cost_rub"] for trip in selected),
            "shallow_blocker": shallow_blocker,
            "trips": selected,
        },
    }
