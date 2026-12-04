import { useEffect, useState } from "react";
import type { FeatureCollection } from "geojson";
import { ScenarioMap } from "./ScenarioMap";
import type { CaseData, Plan, Scenario } from "./types";

const dateFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" });
const rubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0,
});

function formatDay(value: string) {
  return dateFormat.format(new Date(`${value}T00:00:00Z`));
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Ошибка загрузки: HTTP ${response.status}`);
  }
  return response.json();
}

function Comparison({ plan, data }: { plan: Plan; data: CaseData }) {
  const { original, proposal, conditions } = plan;
  return (
    <div className="comparison">
      <section className="card conditions">
        <h2>Обстановка на Яне</h2>
        <dl className="readings">
          <div><dt>Куйгинский перекат</dt><dd>{conditions.kuyginsky_cm} <small>см</small></dd></div>
          <div><dt>Гидропост Усть-Куйга</dt><dd>{conditions.gauge_cm} <small>см</small></dd></div>
        </dl>
        <p>{conditions.notice}</p>
        <p>Глубина для расчёта: <strong>{conditions.planning_depth_cm} см</strong>
          {" · Прогноз по "}{formatDay(conditions.forecast_until)}
          {conditions.water_temperature_c !== null && <> · Вода: <strong>
            {conditions.water_temperature_c.toLocaleString("ru-RU")} °C</strong></>}</p>
        <a href={conditions.source} target="_blank" rel="noreferrer">Путевой бюллетень ↗</a>
      </section>

      <section className="card route-card original-card">
        <div className="route-heading">
          <h2>Исходный план</h2>
          <span className={original.feasible ? "badge ready" : "badge risk"}>
            {original.feasible ? "Проходит" : "Недоступен"}
          </span>
        </div>
        <p className="route-name">Нижнеянск → Усть-Куйга</p>
        <p>Сухогруз · {data.cargo_tons} т · {formatDay(original.departure)} → {formatDay(original.arrival)}</p>
        <p>{original.reason}</p>
        <strong className="result">{original.on_time_tons} из {data.cargo_tons} т к сроку</strong>
      </section>

      <section className="card route-card proposal-card">
        <h2>Предлагаемый план</h2>
        <strong className="result">{proposal.on_time_tons} из {data.cargo_tons} т к сроку</strong>
        <ul className="trips">
          {proposal.trips.map((trip) => (
            <li key={`${trip.route}-${trip.transport}-${trip.departure}`} title={trip.reason}>
              <div><strong>{trip.transport}</strong><span>{trip.tons} т</span></div>
              <p>{trip.route === "river" ? "Нижнеянск" : "Якутск"} → Усть-Куйга · {formatDay(trip.departure)}
                {trip.departure !== trip.arrival && <> → {formatDay(trip.arrival)}</>}</p>
              <p>{trip.reason}</p>
            </li>
          ))}
        </ul>
        {proposal.shallow_blocker && <p>Малая осадка: {proposal.shallow_blocker}</p>}
        {proposal.late_tons > 0 && <p className="shortage"><strong>{proposal.late_tons} т</strong> с опозданием</p>}
        {proposal.unassigned_tons > 0 && <p className="shortage"><strong>{proposal.unassigned_tons} т</strong> без доступного рейса</p>}
        <p className="price">Расчётная стоимость <strong>{rubles.format(proposal.cost_rub)}</strong></p>
      </section>
    </div>
  );
}

export function App() {
  const [loaded, setLoaded] = useState<{ data: CaseData; basemap: FeatureCollection } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [date, setDate] = useState("");
  const [scenario, setScenario] = useState<Scenario>("base");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planError, setPlanError] = useState(false);
  const [retry, setRetry] = useState(0);
  const decisionDate = date || loaded?.data.default_date;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getJson<CaseData>("/api/case", controller.signal),
      getJson<FeatureCollection>("/data/basemap.geojson", controller.signal),
    ]).then(([data, basemap]) => setLoaded({ data, basemap })).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!decisionDate) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ as_of: decisionDate, scenario });
    setPlanError(false);
    getJson<Plan>(`/api/plan?${query}`, controller.signal).then(setPlan).catch(() => {
      if (!controller.signal.aborted) setPlanError(true);
    });
    return () => controller.abort();
  }, [decisionDate, scenario, retry]);

  const activePlan = plan && plan.as_of === decisionDate && plan.scenario === scenario ? plan : null;

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <span className="brand">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M3 16c3.5 0 3.5-2 7-2s3.5 2 7 2c2 0 3-.6 4-1.2M3 20c3.5 0 3.5-2 7-2s3.5 2 7 2c2 0 3-.6 4-1.2M5 11l4-7 3 4 2-2 4 5"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Северный завоз
          </span>
          <span className="topbar-note">Навигация 2026</span>
        </div>
      </header>
      <main className="shell">
        <section className="intro">
          <p className="eyebrow">Исторический сценарий · Якутия</p>
          <h1>Доставка в Усть-Куйгу</h1>
          <p>Сравните речной план с предложением для выбранной даты навигации.</p>
        </section>
        {!loaded && (
          <div className="card status-card" role="status">
            {loadError ? (
              <>Не удалось загрузить карту или данные. <button onClick={() => window.location.reload()}>Повторить</button></>
            ) : "Загружаем карту и данные…"}
          </div>
        )}
        {loaded && (
          <>
            <section className="card scenario-controls" aria-label="Настройки сценария">
              <div className="date-control">
                <label htmlFor="decision-date">Дата среза</label>
                <select id="decision-date" value={decisionDate} onChange={(event) => setDate(event.target.value)}>
                  {loaded.data.decision_dates.map((day) => <option key={day} value={day}>{formatDay(day)} 2026</option>)}
                </select>
              </div>
              <fieldset>
                <legend>Условия расчёта</legend>
                <div className="segmented">
                  <button type="button" aria-pressed={scenario === "base"} onClick={() => setScenario("base")}>Базовые</button>
                  <button type="button" aria-pressed={scenario === "cautious"} onClick={() => setScenario("cautious")}>Осторожные</button>
                </div>
              </fieldset>
              <div className="delivery-target">
                <span>Сценарная партия</span>
                <strong>{loaded.data.cargo_tons} т продовольствия до {formatDay(loaded.data.deadline)}</strong>
              </div>
              {scenario === "cautious" && <p className="scenario-note">
                Осторожный расчёт вычитает {loaded.data.cautious_margin_cm} см из оценки глубины.
              </p>}
            </section>

            <div className="workspace">
              <ScenarioMap data={loaded.data} basemap={loaded.basemap} plan={activePlan} />
              {activePlan ? <Comparison data={loaded.data} plan={activePlan} /> : (
                <div className="card status-card" role="status">
                  {planError ? <>Не удалось пересчитать план. <button onClick={() => setRetry(retry + 1)}>Повторить</button></>
                    : "Пересчитываем план…"}
                </div>
              )}
            </div>

            <div className="sources">
              <section className="card source-card">
                <h2>Глубина на Куйгинском перекате</h2>
                <ul className="history">
                  {loaded.data.history.map((item) => (
                    <li key={item.date} className={item.date === decisionDate ? "current" : ""}>
                      <a href={item.source} target="_blank" rel="noreferrer">{formatDay(item.date)} ↗</a>
                      <strong>{item.depth_cm} см</strong>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card source-card">
                <h2>Факт навигации 2026</h2>
                <p>Из Якутска в Усть-Куйгу доставили <strong>{loaded.data.reported_delivery.tons} т овощей</strong>
                  {" двумя дополнительными авиарейсами."} Об этом сообщили {formatDay(loaded.data.reported_delivery.publication_date)}.</p>
                <p>Это опубликованный факт. Партия, сроки, тарифы и наличие транспорта на карте заданы для сценария.</p>
                <a href={loaded.data.reported_delivery.source} target="_blank" rel="noreferrer">Сообщение Улус.Медиа ↗</a>
              </section>
            </div>
          </>
        )}
      </main>
      <footer className="shell page-footer">Ретроспектива по открытым данным. Расчёт помогает сравнить варианты и не используется для управления судном.</footer>
    </>
  );
}
