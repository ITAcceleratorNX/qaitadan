// Нагрузка на время выкатки: 10 клиентов читают и пишут через web, пока не придёт SIGTERM.
// Без входа API отвечает 401, а на пустую форму входа — 400: значит, запрос дошёл до backend.
// Всё остальное (502, 503, обрыв соединения) — потерянный запрос. Итог — одна строка JSON:
// сколько запросов, какие потеряны и сколько миллисекунд прошло от первого до последнего.
const REQUESTS = [
  { method: 'GET', path: '/api/v1/employees', expected: 401 },
  { method: 'POST', path: '/api/v1/auth/login', expected: 400 },
];
const CLIENTS = 10;
const PAUSE_MS = 5;

const lost = {};
let firstLost = 0;
let lastLost = 0;
let total = 0;
let stopped = false;

async function send({ method, path, expected }) {
  let result;
  try {
    const response = await fetch(`${process.env.TARGET}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    await response.arrayBuffer();
    result = response.status;
  } catch (error) {
    result = error.cause?.code ?? error.message;
  }
  total += 1;
  if (result !== expected) {
    const key = `${method} ${result}`;
    lost[key] = (lost[key] ?? 0) + 1;
    lastLost = Date.now();
    firstLost ||= lastLost;
  }
}

async function client() {
  while (!stopped) {
    for (const request of REQUESTS) await send(request);
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

process.on('SIGTERM', () => (stopped = true));
Promise.all(Array.from({ length: CLIENTS }, client)).then(() =>
  console.log(JSON.stringify({ total, outageMs: lastLost - firstLost, lost })),
);
