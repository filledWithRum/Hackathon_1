import type { LineString } from "geojson";

export type Scenario = "base" | "cautious";
export type Route = "river" | "air";

export interface Location {
  name: string;
  note: string;
  coordinates: [number, number];
}

export interface CaseData {
  cargo_tons: number;
  deadline: string;
  decision_dates: string[];
  default_date: string;
  cautious_margin_cm: number;
  locations: Location[];
  routes: Record<Route, LineString>;
  history: { date: string; depth_cm: number; source: string }[];
  reported_delivery: { tons: number; flights: number; publication_date: string; source: string };
}

export interface Trip {
  route: Route;
  transport: string;
  departure: string;
  arrival: string;
  tons: number;
  cost_rub: number;
  reason: string;
}

export interface Plan {
  as_of: string;
  scenario: Scenario;
  conditions: {
    kuyginsky_cm: number;
    gauge_cm: number;
    planning_depth_cm: number;
    forecast_until: string;
    water_temperature_c: number | null;
    closed: boolean;
    notice: string;
    source: string;
  };
  original: {
    departure: string;
    arrival: string;
    required_depth_cm: number;
    feasible: boolean;
    on_time_tons: number;
    reason: string;
  };
  proposal: {
    trips: Trip[];
    on_time_tons: number;
    late_tons: number;
    unassigned_tons: number;
    cost_rub: number;
    shallow_blocker: string | null;
  };
}
