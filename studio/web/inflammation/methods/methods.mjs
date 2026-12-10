import {alignedRank, comparisonMethods, comparisonOptions, demoWeeks, dietaryInputGroups, dietMethods, ensemble, ensembleMethod, inputs, presets, processingMethods, validPercent} from './model.mjs';
import {comparisonPanel} from './panel.mjs';

function mountComparison(root, embedded) {
  root.innerHTML = comparisonPanel;
  root.querySelector('.method-breakdown').open = !embedded;
  const $ = selector => root.querySelector(selector);
  const storageKey = 'nourish-method-comparison-v1';
  const ownFields = [...inputs, ...processingMethods];
  const darkColors = {
    ensemble: '#f0ebd5', dis: '#86ce9b', edip: '#c7acef', dii: '#ed9a6f',
    edii: '#8fc1f9', aidi: '#eda9cd', medas: '#cadf8e', novaRank: '#f3b363',
    nova: '#f3b363', siga: '#c7acef', unc: '#a7ce8e',
  };
  const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
  const seriesColor = method => darkMode.matches ? darkColors[method.id] : method.color;
  const numberFormat = new Intl.NumberFormat('en', {maximumFractionDigits: 1});
  const display = value => value === null ? '—' : numberFormat.format(value);
  const weekLabel = index => `Week ${index + 1}`;
  const ownWeeks = readOwnWeeks();
  let mode = 'demo';
  let selected = demoWeeks.length - 1;
  let weights = {...presets[1].weights};
  let method = ensembleMethod;
  let view = 'graph';
  let points = [];
  const isEnsemble = () => method.id === ensembleMethod.id;
  const isCalorieShare = () => processingMethods.includes(method);
  const chartValue = value => value === null ? '—' : display(value) + (isCalorieShare() ? '%' : '');

  function readOwnWeeks() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return demoWeeks.map((_, index) => Object.fromEntries(
        ownFields.flatMap(({id}) => validPercent(saved?.[index]?.[id]) ? [[id, saved[index][id]]] : []),
      ));
    } catch {
      return demoWeeks.map(() => ({}));
    }
  }

  function methodCards(methods, week, units = '') {
    return methods.map(method => {
      const value = alignedRank(week, method);
      const label = value === null ? 'No value entered' : `${display(value)}${units || ' percentile'}`;
      return `<article class="method-card" style="--series-color:${seriesColor(method)}">
        <div class="method-top"><h3>${method.name}</h3><strong aria-label="${label}">${display(value)}${value === null ? '' : units}</strong></div>
        <p class="method-name">${method.full}</p>
        <div class="method-bar" aria-hidden="true"><span style="width:${value ?? 0}%"></span></div>
      </article>`;
    }).join('');
  }

  function renderHierarchy(week, result) {
    let branches;
    let note;
    if (isEnsemble()) {
      branches = result.components.map(part => ({
        label: part.name,
        value: part.points === null ? 'Missing' : `${display(part.points)} pts`,
        meta: [`${display(part.share * 100)}% weight`, part.rank === null ? 'Percentile unavailable' : `Percentile ${display(part.rank)}`],
        bar: part.share * 100,
        color: seriesColor(part),
      }));
      note = branches.length ? 'Contribution = aligned percentile × weight.' : 'Set a weight above zero in Ensemble settings.';
    } else if (method.id === 'novaRank' || isCalorieShare()) {
      const processing = method.id === 'novaRank' ? processingMethods[0] : method;
      const share = alignedRank(week, processing);
      const remainder = share === null ? null : 100 - share;
      branches = [[processing.full, share], ['Remaining calorie share', remainder]].map(([label, value]) => ({
        label, value: value === null ? 'Missing' : `${display(value)}%`, bar: value, color: seriesColor(processing),
      }));
      note = method.id === 'novaRank'
        ? 'The rank compares the Group 4 calorie share with a reference population.'
        : 'The denominator is total calories for the week.';
    } else {
      branches = dietaryInputGroups[method.id].map(([label, examples]) => ({label, meta: [examples]}));
      note = 'Examples of inputs to the published method. This view uses a precomputed score.';
    }
    $('#hierarchy-view').innerHTML = `<p class="support hierarchy-note">${note}</p>${branches.length ? `
      <ul class="hierarchy-list" aria-label="${method.name} components">${branches.map(branch => `
        <li><div class="hierarchy-item"><div class="hierarchy-label"><strong>${branch.label}</strong>${branch.value ? `<span>${branch.value}</span>` : ''}</div>
          ${branch.meta ? `<ul class="hierarchy-meta">${branch.meta.map(line => `<li>${line}</li>`).join('')}</ul>` : ''}
          ${Number.isFinite(branch.bar) ? `<div class="method-bar" aria-hidden="true"><span style="width:${branch.bar}%;--series-color:${branch.color}"></span></div>` : ''}
        </div></li>`).join('')}</ul>` : ''}`;
  }

  function renderChartTable() {
    $('#trend-table').innerHTML = `<table aria-label="${method.name} weekly values">
      <thead><tr><th scope="col">Week</th><th scope="col">${method.name}</th></tr></thead>
      <tbody>${points.map((value, index) => `<tr aria-current="${index === selected}"><th scope="row">${index + 1}</th>
        <td>${chartValue(value)}</td></tr>`).join('')}</tbody></table>`;
  }

  function drawChart() {
    const canvas = $('#trend-chart');
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    const left = isCalorieShare() ? 45 : 36;
    const right = width - (width < 440 ? 18 : 28);
    const top = 13;
    const bottom = height - 30;
    const x = index => left + (right - left) * index / (demoWeeks.length - 1);
    const y = value => bottom - (bottom - top) * value / 100;
    const theme = getComputedStyle(canvas);
    const line = (x1, y1, x2, y2) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    ctx.font = '13px system-ui, sans-serif';
    ctx.strokeStyle = theme.getPropertyValue('--chart-grid').trim();
    ctx.fillStyle = theme.getPropertyValue('--chart-ink').trim();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const tick of [0, 25, 50, 75, 100]) {
      line(left, y(tick), right, y(tick));
      ctx.fillText(isCalorieShare() ? `${tick}%` : tick, left - 8, y(tick));
    }
    ctx.strokeStyle = '#92a68c';
    ctx.setLineDash([4, 4]);
    line(x(selected), top, x(selected), bottom);
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    for (let index = 0; index < demoWeeks.length; index++) {
      ctx.fillText(width < 440 ? `W${index + 1}` : weekLabel(index), x(index), bottom + 17);
    }
    ctx.strokeStyle = seriesColor(method);
    ctx.fillStyle = seriesColor(method);
    ctx.lineWidth = 2.5;
    points.forEach((value, index) => {
      if (value === null) return;
      if (index > 0 && points[index - 1] !== null) line(x(index - 1), y(points[index - 1]), x(index), y(value));
      ctx.beginPath();
      ctx.arc(x(index), y(value), index === selected ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function render() {
    const weeks = mode === 'demo' ? demoWeeks : ownWeeks;
    const week = weeks[selected];
    const result = isEnsemble() ? ensemble(week, weights) : null;
    points = weeks.map(entry => result ? ensemble(entry, weights).score : alignedRank(entry, method));
    const unit = isCalorieShare() ? 'Share of total calories' : result
      ? 'Weighted percentile points · research prototype' : 'Aligned percentile';
    $('#view-title').textContent = view === 'graph' ? 'Trends by week' : 'Method hierarchy';
    $('#view-unit').textContent = `${method.name} · ${unit}`;
    $('#method-score').innerHTML = `<strong>${chartValue(points[selected])}</strong><span>${weekLabel(selected)}</span>`;
    $('#graph-view').hidden = view !== 'graph';
    $('#hierarchy-view').hidden = view !== 'hierarchy';
    $('#ensemble-settings').hidden = !result;
    $('#trend-caption').textContent = points.every(value => value === null)
      ? 'No values for this method yet.'
      : points.some(value => value === null) ? 'Gaps indicate unavailable inputs.' : '';
    if (view === 'hierarchy') renderHierarchy(week, result);
    else {
      renderChartTable();
      drawChart();
    }
    $('#diet-values').innerHTML = methodCards(dietMethods, week);
    $('#processing-values').innerHTML = methodCards(processingMethods, week, '%');
    const novaRank = week.novaRank;
    $('#nova-rank').textContent = validPercent(novaRank)
      ? `NOVA in the chart and ensemble uses the Group 4 share’s reference percentile (${display(novaRank)}), calculated separately from the calorie share above.`
      : 'The chart and ensemble use the NOVA Group 4 share’s reference percentile when available.';
  }

  function syncEntryFields() {
    $('#entry-week').textContent = weekLabel(selected).toLowerCase();
    $('#entry-status').textContent = '';
    $('#score-fields').querySelectorAll('input').forEach(input => {
      input.value = ownWeeks[selected][input.dataset.score] ?? '';
    });
  }

  $('#week').innerHTML = demoWeeks.map((_, index) => `<option value="${index}">${weekLabel(index)}</option>`).join('');
  $('#week').value = selected;
  $('#week').addEventListener('change', event => {
    selected = Number(event.target.value);
    syncEntryFields();
    render();
  });

  root.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    root.querySelectorAll('[data-mode]').forEach(tab => tab.setAttribute('aria-pressed', tab === button));
    const own = mode === 'own';
    $('#entry-panel').hidden = !own;
    if (own) $('#entry-panel').open = true;
    $('#data-note').textContent = own ? 'Scores you enter are stored in this browser.' : 'Illustrative values for six weeks.';
    syncEntryFields();
    render();
  }));

  $('#score-fields').innerHTML = ownFields.map(method => {
    const label = method.id === 'novaRank' ? 'NOVA Group 4 share percentile'
      : processingMethods.includes(method) ? `${method.name} · ${method.full} (%)` : `${method.name} percentile`;
    return `<label>${label}<input type="number" min="0" max="100" step="any" data-score="${method.id}" placeholder="0–100"></label>`;
  }).join('');
  $('#score-fields').addEventListener('input', event => {
    const input = event.target;
    const week = ownWeeks[selected];
    const value = input.valueAsNumber;
    if (!input.validity.valid) {
      $('#entry-status').textContent = 'Enter a number between 0 and 100 or clear the field.';
      return;
    }
    if (validPercent(value)) week[input.dataset.score] = value;
    else delete week[input.dataset.score];
    try {
      localStorage.setItem(storageKey, JSON.stringify(ownWeeks));
      $('#entry-status').textContent = 'Saved in this browser.';
    } catch {
      $('#entry-status').textContent = 'Browser storage is unavailable. Scores will last for this visit.';
    }
    render();
  });

  function select(methodId, nextView) {
    method = comparisonMethods.find(({id}) => id === methodId) ?? ensembleMethod;
    view = nextView;
    $('#score-method').value = method.id;
    root.querySelectorAll('[data-view]').forEach(tab => tab.setAttribute('aria-pressed', tab.dataset.view === view));
    render();
  }
  $('#score-method').innerHTML = comparisonOptions();
  $('#score-method').addEventListener('change', event => select(event.target.value, view));
  root.querySelectorAll('[data-view]').forEach(button =>
    button.addEventListener('click', () => select(method.id, button.dataset.view)));

  $('#preset').innerHTML = presets.map(({id, label}) => `<option value="${id}">${label}</option>`).join('')
    + '<option value="custom" disabled>Custom weights</option>';
  $('#preset').value = presets[1].id;
  $('#preset').addEventListener('change', event => {
    weights = {...presets.find(({id}) => id === event.target.value).weights};
    syncWeightFields();
    render();
  });
  $('#weight-fields').innerHTML = '<p class="support weight-hint">Enter relative weights from 0 to 100. Zero removes a method.</p>'
    + inputs.map(({id, name}) => `<div class="weight-row"><label for="weight-${id}">${name}</label><input id="weight-${id}" type="number" min="0" max="100" step="any" data-weight="${id}"></div>`).join('')
    + '<p class="support" id="weight-status" role="status"></p>';
  function syncWeightFields() {
    $('#weight-fields').querySelectorAll('input').forEach(input => { input.value = weights[input.dataset.weight] ?? 0; });
    $('#weight-status').textContent = '';
  }
  $('#weight-fields').addEventListener('input', event => {
    const input = event.target;
    if (!input.validity.valid) {
      $('#weight-status').textContent = 'Enter a weight between 0 and 100.';
      return;
    }
    $('#weight-status').textContent = '';
    weights[input.dataset.weight] = input.valueAsNumber || 0;
    $('#preset').value = 'custom';
    render();
  });
  syncWeightFields();

  $('#method-notes').innerHTML = [...dietMethods, ...processingMethods].map(method =>
    `<p><strong>${method.name}.</strong> ${method.detail} ${method.reference ?? ''} <a href="${method.source}">Source</a></p>`,
  ).join('');
  const observer = new ResizeObserver(drawChart);
  observer.observe($('#trend-chart'));
  darkMode.addEventListener('change', render);
  render();
  return {select};
}

const root = typeof document === 'undefined' ? null : document.querySelector('[data-comparison]');
const originalParent = root?.parentElement;
const disclosure = root?.closest('#compare-methods');
let comparison;
function ensureComparison() {
  comparison ??= mountComparison(root, !!disclosure);
  return comparison;
}
if (root) {
  if (disclosure) {
    const mountWhenOpen = () => {
      if (!disclosure.open) return;
      ensureComparison();
      disclosure.removeEventListener('toggle', mountWhenOpen);
    };
    disclosure.addEventListener('toggle', mountWhenOpen);
    if (location.hash === '#compare-methods') disclosure.open = true;
    mountWhenOpen();
  } else {
    ensureComparison();
  }
}

export function showComparisonIn(container, methodId, view) {
  if (!root) return;
  if (root.parentElement !== container) container.append(root);
  ensureComparison().select(methodId, view);
}

export function restoreComparisonFrom(container) {
  if (root?.parentElement === container) originalParent.append(root);
}
