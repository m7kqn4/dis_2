"use strict";
const $ = id => document.getElementById(id);
const EPS = 1e-9;

let currentSolution = null;

/* ---------- Форматирование ---------- */
function fmt(n, digits = 4) {
  if (Math.abs(n) < 1e-7) n = 0;
  if (Math.abs(n - 1) < 1e-7) n = 1;
  return Number(n.toFixed(digits)).toString().replace(".", ",");
}
const vec = a => "(" + a.map(x => fmt(x)).join("; ") + ")";

/* ---------- Ввод ---------- */
function readMatrix() {
  const ids = ["a11","a12","a13","a21","a22","a23"];
  if (ids.some(id => $(id).value.trim() === "")) throw new Error("Заполните все элементы.");
  const n = ids.map(id => Number($(id).value));
  if (n.some(x => !Number.isFinite(x))) throw new Error("Некорректные числа.");
  return [n.slice(0,3), n.slice(3,6)];
}

/* ---------- Геометрия ---------- */
function intersections(lines) {
  const xs = [0,1];
  for (let i=0; i<lines.length; i++) for (let j=i+1; j<lines.length; j++) {
    const d = lines[i].slope - lines[j].slope;
    if (Math.abs(d) < EPS) continue;
    const x = (lines[j].intercept - lines[i].intercept) / d;
    if (x >= -EPS && x <= 1+EPS) xs.push(Math.max(0, Math.min(1, x)));
  }
  return [...new Set(xs.map(x => Number(x.toFixed(12))))];
}
const valuesAt = (lines, x) => lines.map(l => l.slope * x + l.intercept);

/* ---------- Этап 1: Исходная матрица A (2x3) ---------- */
function solveOriginal(A) {
  const lines = [0,1,2].map(j => ({
    slope: A[0][j] - A[1][j],
    intercept: A[1][j],
    name: `V${j+1}`
  }));
  let x1 = 0, value = -Infinity;
  for (const t of intersections(lines)) {
    const candidate = Math.min(...valuesAt(lines, t));
    if (candidate > value + EPS) { x1 = t; value = candidate; }
  }
  return { lines, x1, x: [x1, 1-x1], value };
}

/* ---------- Этап 2: Транспонированная Aᵀ (3x2) ---------- */
/* Ищем минимум верхней огибающей. Значение = v. */
function solveTransposed(A) {
  const T = [0,1,2].map(j => [A[0][j], A[1][j]]); // 3x2
  const lines = T.map((row, i) => ({
    slope: row[0] - row[1],
    intercept: row[1],
    name: `U${i+1}`
  }));
  let y1 = 0, value = Infinity;
  for (const t of intersections(lines)) {
    const candidate = Math.max(...valuesAt(lines, t));
    if (candidate < value - EPS) { y1 = t; value = candidate; }
  }
  return { T, lines, y1, y: [y1, 1-y1], value };
}

/* ---------- Решение системы 2х2 ---------- */
function solve2(a,b,d,e,c,f) {
  const det = a*e - b*d;
  if (Math.abs(det) < EPS) return null;
  return [(c*e - b*f)/det, (a*f - c*d)/det];
}

/* ---------- Поиск 3-компонентной стратегии (перебор вершин) ---------- */
/* matrix: 3x2. Ищем p=(p1,p2,p3), p1+p2+p3=1, p>=0, matrix*p (<= или >=) threshold */
function recoverThreeStrategy(matrix, threshold, relation) {
  if (matrix.length !== 3) throw new Error("Требуется 3 стратегии.");
  const C = [
    { a:-1, b:0, c:0 },
    { a:0, b:-1, c:0 },
    { a:1, b:1, c:1 }
  ];
  for (let k=0; k<matrix[0].length; k++) {
    const b0 = matrix[0][k], b1 = matrix[1][k], b2 = matrix[2][k];
    if (relation === "le") C.push({ a: b0-b2, b: b1-b2, c: threshold-b2 });
    else                   C.push({ a: b2-b0, b: b2-b1, c: b2-threshold });
  }

  const candidates = [];
  for (let i=0; i<C.length; i++) for (let j=i+1; j<C.length; j++) {
    const p = solve2(C[i].a, C[i].b, C[j].a, C[j].b, C[i].c, C[j].c);
    if (!p) continue;
    const [p1, p2] = p, raw = [p1, p2, 1-p1-p2];
    if (raw.some(z => z < -1e-7)) continue;
    const strategy = raw.map(z => Math.abs(z) < 1e-9 ? 0 : z);
    const payoffs = Array.from({length: matrix[0].length}, (_, k) =>
      matrix.reduce((s, row, i) => s + row[k] * strategy[i], 0)
    );
    const feasible = relation === "le"
      ? payoffs.every(z => z <= threshold + 1e-7)
      : payoffs.every(z => z >= threshold - 1e-7);
    if (feasible) candidates.push({ strategy, payoffs });
  }
  if (!candidates.length) throw new Error("Не удалось найти трёхкомпонентную стратегию.");
  
  candidates.sort((a,b) => {
    const ca = a.strategy.filter(z => z > 1e-7).length;
    const cb = b.strategy.filter(z => z > 1e-7).length;
    if (ca !== cb) return ca - cb;
    return a.strategy[0] - b.strategy[0] || a.strategy[1] - b.strategy[1];
  });
  return candidates[0];
}

/* ---------- Верификация ---------- */
function verifyGame(A, x, y, v) {
  const rowPayoffs = A.map(row => row.reduce((s, a, j) => s + a * y[j], 0));
  const colPayoffs = [0,1,2].map(j => A[0][j] * x[0] + A[1][j] * x[1]);
  const tol = 1e-6;
  const success =
    Math.abs(x[0] + x[1] - 1) < tol && x.every(z => z >= -tol) &&
    Math.abs(y.reduce((s, z) => s + z, 0) - 1) < tol && y.every(z => z >= -tol) &&
    rowPayoffs.every(z => z <= v + tol) && colPayoffs.every(z => z >= v - tol);
  return { rowPayoffs, colPayoffs, success };
}

/* ---------- Главный алгоритм ---------- */
function solveGame(A) {
  const original = solveOriginal(A);
  const transposed = solveTransposed(A);

  // Для проверки точности, что графический метод нашёл одинаковую цену игры
  if (Math.abs(original.value - transposed.value) > 1e-6) {
    console.warn("Внимание: цены игр на двух графиках разошлись. Возможно, нет точного пересечения в вершинах.");
  }
  const v = original.value;

  // Восстановление y из A*y <= v
  const At = [0,1,2].map(j => [A[0][j], A[1][j]]);
  const yRec = recoverThreeStrategy(At, v, "le");

  // Восстановление x из At*x >= v
  const xRec = recoverThreeStrategy(At, v, "ge");

  const check = verifyGame(A, original.x, yRec.strategy, v);

  if (!check.success) throw new Error("Проверка условий оптимальности не пройдена.");

  return {
    A,
    original,
    transposed,
    x: original.x,
    y: yRec.strategy,
    value: v,
    check
  };
}

/* ---------- Отрисовка графиков ---------- */
function drawChart(canvasId, lines, mode, optimal, value, valueSymbol = "v", variableSymbol = "x") {
  const canvas = $(canvasId);
  const width = Math.max(270, canvas.clientWidth || 440);
  const height = 300;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const p = { l: 54, r: 16, t: 18, b: 43 };
  const pw = width - p.l - p.r, ph = height - p.t - p.b;

  const all = [];
  lines.forEach(l => all.push(l.intercept, l.slope + l.intercept));
  all.push(value);
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 1e-8) { min -= 1; max += 1; }
  const pad = (max - min) * 0.14;
  min -= pad; max += pad;

  const rawStep = (max - min) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const stepFactor = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  const tickStep = stepFactor * mag;
  min = Math.floor(min / tickStep) * tickStep;
  max = Math.ceil(max / tickStep) * tickStep;
  if (max === min) max = min + tickStep;

  const yTicks = [];
  for (let z = min; z <= max + tickStep * 0.5; z += tickStep) yTicks.push(z);

  const X = x => p.l + x * pw;
  const Y = y => p.t + (max - y) / (max - min) * ph;
  const colors = ["#438fbd", "#65ad9d", "#9a86c5"];

  ctx.clearRect(0, 0, width, height);

  // Сетка Y
  ctx.strokeStyle = "#e8f0f5"; ctx.lineWidth = 1;
  yTicks.forEach(z => {
    const yy = Y(z);
    ctx.beginPath(); ctx.moveTo(p.l, yy); ctx.lineTo(width - p.r, yy); ctx.stroke();
  });
  ctx.strokeStyle = "#8295a3"; ctx.lineWidth = 1;
  yTicks.forEach(z => {
    const yy = Y(z);
    ctx.beginPath(); ctx.moveTo(p.l - 4, yy); ctx.lineTo(p.l, yy); ctx.stroke();
  });
  ctx.fillStyle = "#647d8d"; ctx.font = "11px Arial"; ctx.textAlign = "right";
  yTicks.forEach(z => ctx.fillText(fmt(z), p.l - 8, Y(z) + 4));

  // Сетка X
  ctx.strokeStyle = "#e8f0f5";
  for (let i = 0; i <= 4; i++) {
    const xx = X(i / 4);
    ctx.beginPath(); ctx.moveTo(xx, p.t); ctx.lineTo(xx, height - p.b); ctx.stroke();
  }
  ctx.strokeStyle = "#8295a3"; ctx.textAlign = "center";
  for (let i = 0; i <= 4; i++) {
    const xx = X(i / 4);
    ctx.beginPath(); ctx.moveTo(xx, height - p.b); ctx.lineTo(xx, height - p.b + 4); ctx.stroke();
    ctx.fillStyle = "#647d8d"; ctx.fillText(fmt(i / 4, 2), xx, height - 22);
  }

  // Оси
  ctx.strokeStyle = "#8ca1af"; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(p.l, p.t); ctx.lineTo(p.l, height - p.b); ctx.lineTo(width - p.r, height - p.b);
  ctx.stroke();

  // Линии V_j / U_i
  lines.forEach((l, i) => {
    ctx.beginPath(); ctx.strokeStyle = colors[i]; ctx.lineWidth = 2;
    ctx.moveTo(X(0), Y(l.intercept));
    ctx.lineTo(X(1), Y(l.slope + l.intercept));
    ctx.stroke();
    ctx.fillStyle = colors[i]; ctx.font = "12px Arial"; ctx.textAlign = "left";
    const t = 0.78;
    ctx.fillText(`${mode === "lower" ? "V" : "U"}${i + 1}`,
      X(t) + 5, Y(l.slope * t + l.intercept) - 6);
  });

  // Огибающая
  ctx.beginPath(); ctx.strokeStyle = "#244e6a"; ctx.lineWidth = 3.5;
  for (let i = 0; i <= 300; i++) {
    const t = i / 300;
    const vv = valuesAt(lines, t);
    const env = mode === "lower" ? Math.min(...vv) : Math.max(...vv);
    if (i === 0) ctx.moveTo(X(t), Y(env)); else ctx.lineTo(X(t), Y(env));
  }
  ctx.stroke();

  // Точка оптимума
  const yOpt = Y(value), xOpt = X(optimal);
  ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = "#7ca9c4"; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(xOpt, yOpt); ctx.lineTo(p.l, yOpt); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(xOpt, yOpt); ctx.lineTo(xOpt, height - p.b); ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#244e6a";
  ctx.beginPath(); ctx.arc(xOpt, yOpt, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(p.l, yOpt, 3, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = "#244e6a"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(p.l - 5, yOpt); ctx.lineTo(p.l + 5, yOpt); ctx.stroke();

  ctx.fillStyle = "#244e6a"; ctx.font = "bold 11px Arial"; ctx.textAlign = "left";
  ctx.fillText(`${valueSymbol} = ${fmt(value)}`, p.l + 8, yOpt - 7);

  ctx.textAlign = "center";
  ctx.fillText(`${variableSymbol}₁ = ${fmt(optimal)}`, xOpt, height - p.b + 16);

  ctx.fillStyle = "#8295a3"; ctx.font = "11px Arial";
  ctx.fillText(`Вероятность ${variableSymbol}₁`, p.l + pw / 2, height - 3);
}

/* ---------- Динамические стили ---------- */
function ensureDynamicStyles() {
  if ($("dynamicMethodStyles")) return;
  const style = document.createElement("style");
  style.id = "dynamicMethodStyles";
  style.textContent = `
    .method-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:18px}
    .method-result{min-width:0;padding:18px;border:1px solid var(--blue-200);border-radius:14px;background:var(--blue-50)}
    .method-result h3{margin:0 0 12px;color:var(--blue-950);font-size:17px}
    .method-result .result-grid{grid-template-columns:1fr;gap:9px;margin-top:0}
    .method-result .result-card{background:#fff;padding:13px}
    .method-result .result-vector{font-size:19px;margin:7px 0 4px}
    .method-explanations{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:14px 0}
    .method-explanation{min-width:0; margin: 0;}
    .method-explanation h3{margin:0 0 9px;color:var(--blue-950);font-size:17px}
    .method-explanation .math-line{overflow-wrap:anywhere}
    @media(max-width:760px){.method-results,.method-explanations{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);
}

/* ---------- Рендер результатов ---------- */
function makeMethodResult(title, method, priceLabel) {
  const xLabels = method.x.length === 2 ? "A₁, A₂" : "A₁, A₂, A₃";
  const yLabels = method.y.length === 2 ? "B₁, B₂" : "B₁, B₂, B₃";
  return `<article class="method-result">
    <h3>${title}</h3>
    <div class="result-grid">
      <div class="result-card">
        <div class="result-caption">Стратегия 1-го игрока</div>
        <div class="result-vector">x* = ${vec(method.x)}</div>
        <div class="result-note">Вероятности ${xLabels}</div>
      </div>
      <div class="result-card">
        <div class="result-caption">Стратегия 2-го игрока</div>
        <div class="result-vector">y* = ${vec(method.y)}</div>
        <div class="result-note">Вероятности ${yLabels}</div>
      </div>
      <div class="result-card value-card">
        <div class="result-caption">${priceLabel}</div>
        <div class="value-result">${fmt(method.value)}</div>
        <div class="result-note">Цена игры</div>
      </div>
    </div>
  </article>`;
}

function renderResult(s) {
  ensureDynamicStyles();
  const grid = $("resultPanel").querySelector(".result-grid");
  grid.classList.add("method-results");
  grid.innerHTML = 
    makeMethodResult("Этап 1 (матрица A)", {x: s.x, y: s.y, value: s.original.value}, "Цена игры v") +
    makeMethodResult("Этап 2 (матрица Aᵀ)", {x: s.x, y: s.transposed.y, value: s.transposed.value}, "Цена игры v");
  $("resultPanel").hidden = false;
  $("details").hidden = true;
  $("detailsBtn").setAttribute("aria-expanded", "false");
  $("detailsButtonText").textContent = "Развернуть решение";
}

/* ---------- Объяснения ---------- */
function methodExplanation(title, s) {
  const { x, y, value, check } = s;
  const rowPayoffs = check.rowPayoffs.map(fmt).join("; ");
  const colPayoffs = check.colPayoffs.map(fmt).join("; ");
  return `<article class="panel method-explanation">
    <h3>${title}</h3>
    <p>По графику A найден максимум нижней огибающей: x₁ = ${fmt(s.original.x1)}.
       Стратегия 1-го игрока: <strong>x* = ${vec(x)}</strong>.</p>
    <p>Стратегия 2-го игрока восстанавливается из условий A·y ≤ v:</p>
    <div class="math-line"><strong>y* = ${vec(y)}</strong></div>
    <p><strong>Проверка:</strong> A·y = (${rowPayoffs}) ≤ ${fmt(value)};
       xᵀ·A = (${colPayoffs}) ≥ ${fmt(value)}.</p>
    <p>Цена игры: <strong>v = ${fmt(value)}</strong>.</p>
  </article>`;
}

function renderDetails(s) {
  $("formulaOriginal").innerHTML = s.original.lines.map((l, j) =>
    `<div class="formula-item"><strong>V${j+1}</strong>(${fmt(s.A[0][j])}x₁ + ${fmt(s.A[1][j])}x₂)</div>`).join("");
  
  $("formulaTransposed").innerHTML = s.transposed.lines.map((l, i) =>
    `<div class="formula-item"><strong>U${i+1}</strong>(${fmt(s.transposed.T[i][0])}y₁ + ${fmt(s.transposed.T[i][1])}y₂)</div>`).join("");

  $("methodExplanations").innerHTML = methodExplanation("Результат графического метода", s);

  $("verification").innerHTML = `
    <p><strong>Условия для стратегий:</strong></p>
    <p>Сумма вероятностей x*: ${fmt(s.x[0])} + ${fmt(s.x[1])} = 1 (OK)</p>
    <p>Сумма вероятностей y*: ${s.y.map(fmt).join(" + ")} = 1 (OK)</p>
    <p><strong>Проверка выигрышей:</strong></p>
    <p>Вектор A·y = (${s.check.rowPayoffs.map(fmt).join("; ")}) ≤ v = ${fmt(s.value)}</p>
    <p>Вектор xᵀ·A = (${s.check.colPayoffs.map(fmt).join("; ")}) ≥ v = ${fmt(s.value)}</p>
    <p style="margin-top:10px;color:green;font-weight:bold;">Все условия оптимальности выполнены!</p>
  `;
}

function renderSolution(s) {
  renderDetails(s);
  requestAnimationFrame(() => {
    drawChart("chartOriginal", s.original.lines, "lower", s.original.x1, s.original.value, "v", "x");
    drawChart("chartTransposed", s.transposed.lines, "upper", s.transposed.y1, s.transposed.value, "v", "y");
  });
}

/* ---------- Слушатели ---------- */
$("solveBtn").addEventListener("click", () => {
  $("error").textContent = "";
  try {
    currentSolution = solveGame(readMatrix());
    renderResult(currentSolution);
    $("resultPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    $("resultPanel").hidden = true;
    $("details").hidden = true;
    $("error").textContent = e.message || "Не удалось решить игру.";
  }
});

$("exampleBtn").addEventListener("click", () => {
  [4, 2, 6, 1, 5, 3].forEach((v, i) => $(["a11","a12","a13","a21","a22","a23"][i]).value = v);
  $("error").textContent = "";
});

$("detailsBtn").addEventListener("click", () => {
  const opening = $("details").hidden;
  $("details").hidden = !opening;
  $("detailsBtn").setAttribute("aria-expanded", String(opening));
  $("detailsButtonText").textContent = opening ? "Свернуть решение" : "Развернуть решение";
  if (opening && currentSolution) {
    renderSolution(currentSolution);
    $("details").scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

window.addEventListener("resize", () => {
  if (currentSolution && !$("details").hidden) renderSolution(currentSolution);
});

// Автозапуск при загрузке
$("solveBtn").click();