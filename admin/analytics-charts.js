// Hand-built charts for the Analytics page: a line chart with an optional comparison line,
// and bar lists. Plain SVG and HTML, no chart library. Colours come from analytics.css.
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Helpers
  // ==========================================
  const SVG = 'http://www.w3.org/2000/svg';

  const make = (tag, attrs = {}, parent = null) => {
    const node = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (parent) parent.appendChild(node);
    return node;
  };

  // A rounded top for the y-axis: 1, 2, 2.5 or 5 times a power of ten
  const niceMax = (value) => {
    if (!(value > 0)) return 1;
    const power = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value);
    return step * power;
  };

  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

  // ==========================================
  // 2. Line chart
  // ==========================================
  // series: [{ name, values, style: 'main' | 'compare' }]; labels: x-axis text; tipLabels: one per point
  function lineChart(host, options) {
    if (!host) return;
    const draw = () => {
      host.textContent = '';
      const rem = remPx();
      const width = Math.max(host.clientWidth, 280);
      const height = Math.round((options.height || 15) * rem);
      const pad = { top: rem * 0.75, right: rem * 0.75, bottom: rem * 1.75, left: rem * 3.25 };
      const plotW = width - pad.left - pad.right;
      const plotH = height - pad.top - pad.bottom;
      const count = options.labels.length;
      const all = options.series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
      // Zero-based by default; options.fit zooms in on the data's own range (for rates and indexes)
      let bottom = 0;
      let top = niceMax(Math.max(...all, 0));
      let ticks = 4;
      if (options.fit && all.length) {
        // Grid lines land on whole steps, doubling the step until there are 6 lines or fewer
        let step = options.fit;
        const lowest = Math.min(...all);
        const highest = Math.max(...all);
        do {
          bottom = Math.max(Math.floor(lowest / step) * step, 0);
          top = Math.ceil(highest / step) * step;
          if (top - bottom < step * 2) top = bottom + step * 2;
          ticks = Math.round((top - bottom) / step);
          if (ticks > 6) step *= 2;
        } while (ticks > 6);
      }
      const x = (i) => pad.left + (count === 1 ? plotW / 2 : (plotW * i) / (count - 1));
      const y = (v) => pad.top + plotH - (plotH * (v - bottom)) / (top - bottom);

      const svg = make('svg', {
        class: 'line-chart', width, height, viewBox: `0 0 ${width} ${height}`,
        role: 'img', 'aria-label': options.ariaLabel, tabindex: '0'
      }, host);

      // Recessive grid and y labels
      for (let t = 0; t <= ticks; t += 1) {
        const value = bottom + ((top - bottom) * t) / ticks;
        make('line', { class: 'chart-grid', x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value) }, svg);
        const label = make('text', { class: 'chart-axis', x: pad.left - rem * 0.5, y: y(value), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, svg);
        label.textContent = options.format(value, true);
      }

      // Month labels; long ranges show every second or third month
      // As many month labels as fit the width; the last month is always labelled
      const fits = Math.max(2, Math.floor(plotW / (rem * (options.labelWidth || 4.5))));
      const every = Math.max(1, Math.ceil(count / fits));
      options.labels.forEach((text, i) => {
        const shown = i === count - 1 || (i % every === 0 && count - 1 - i >= every);
        if (!shown) return;
        const label = make('text', { class: 'chart-axis', x: x(i), y: height - rem * 0.4, 'text-anchor': count === 1 ? 'middle' : i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }, svg);
        label.textContent = text;
      });

      // Comparison first, so the main line sits on top
      const ordered = [...options.series].sort((a) => (a.style === 'compare' ? -1 : 1));
      ordered.forEach((series) => {
        const points = series.values.map((v, i) => (Number.isFinite(v) ? [x(i), y(v)] : null)).filter(Boolean);
        if (!points.length) return;
        const path = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
        if (series.style === 'main' && points.length > 1 && !options.fit) {
          const base = y(bottom).toFixed(1);
          make('path', { class: 'chart-area', d: `${path} L${points[points.length - 1][0].toFixed(1)},${base} L${points[0][0].toFixed(1)},${base} Z` }, svg);
        }
        make('path', { class: `chart-line is-${series.style}`, d: path }, svg);
        if (series.style === 'main' && !options.noDots) {
          points.forEach(([px, py]) => make('circle', { class: 'chart-dot', cx: px, cy: py, r: rem * 0.3 }, svg));
        }
      });

      // Marked months, such as list-price changes: a short tick under the plot
      (options.marks || []).forEach((i) => {
        make('path', { class: 'chart-mark', d: `M${x(i) - rem * 0.35},${pad.top + plotH + rem * 0.45} L${x(i) + rem * 0.35},${pad.top + plotH + rem * 0.45} L${x(i)},${pad.top + plotH - rem * 0.05} Z` }, svg);
      });

      // Crosshair and tooltip: the pointer finds the nearest month anywhere over the plot
      make('rect', { class: 'chart-hit', x: pad.left - rem, y: pad.top, width: plotW + rem * 2, height: plotH }, svg);
      const cross = make('line', { class: 'chart-cross', y1: pad.top, y2: pad.top + plotH, visibility: 'hidden' }, svg);
      const tip = document.createElement('div');
      tip.className = 'chart-tip';
      tip.hidden = true;
      host.appendChild(tip);
      let active = -1;

      const show = (i) => {
        active = Math.max(0, Math.min(count - 1, i));
        cross.setAttribute('x1', x(active));
        cross.setAttribute('x2', x(active));
        cross.setAttribute('visibility', 'visible');
        tip.textContent = '';
        const head = document.createElement('p');
        head.className = 'chart-tip-head';
        head.textContent = options.tipLabels[active];
        tip.appendChild(head);
        options.series.forEach((series) => {
          const row = document.createElement('p');
          row.className = `chart-tip-row is-${series.style}`;
          const value = document.createElement('strong');
          value.textContent = options.format(series.values[active], false);
          const name = document.createElement('span');
          name.textContent = series.tipNames ? series.tipNames[active] : series.name;
          row.append(value, ' ', name);
          tip.appendChild(row);
        });
        if (options.markNotes && options.markNotes[active]) {
          const note = document.createElement('p');
          note.className = 'chart-tip-note';
          note.textContent = options.markNotes[active];
          tip.appendChild(note);
        }
        tip.hidden = false;
        const left = Math.min(Math.max(x(active) + rem * 0.75, 0), width - tip.offsetWidth);
        tip.style.left = `${x(active) + rem * 0.75 + tip.offsetWidth > width ? x(active) - tip.offsetWidth - rem * 0.75 : left}px`;
        tip.style.top = `${pad.top}px`;
      };
      const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; active = -1; };

      svg.addEventListener('pointermove', (event) => {
        const box = svg.getBoundingClientRect();
        const px = event.clientX - box.left;
        show(count === 1 ? 0 : Math.round(((px - pad.left) / plotW) * (count - 1)));
      });
      svg.addEventListener('pointerleave', hide);
      svg.addEventListener('blur', hide);
      // Same readout from the keyboard: arrows move between months
      svg.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          show(active < 0 ? 0 : active + (event.key === 'ArrowRight' ? 1 : -1));
        } else if (event.key === 'Escape') {
          hide();
        }
      });
    };

    draw();
    // Redraw at the new width when the panel changes size
    if (host.chartObserver) host.chartObserver.disconnect();
    let lastWidth = host.clientWidth;
    host.chartObserver = new ResizeObserver(() => {
      if (Math.abs(host.clientWidth - lastWidth) < 2) return;
      lastWidth = host.clientWidth;
      draw();
    });
    host.chartObserver.observe(host);
  }

  // ==========================================
  // 3. Bar list
  // ==========================================
  // rows: [{ label, value, display, note }]; bars share one scale from zero
  function barList(host, rows, options = {}) {
    if (!host) return;
    host.textContent = '';
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'panel-note';
      empty.textContent = options.empty || 'Nothing to show for these filters.';
      host.appendChild(empty);
      return;
    }
    const max = options.max ?? Math.max(...rows.map((r) => r.value), 0);
    const list = document.createElement('ul');
    list.className = 'bar-list';
    rows.forEach((row) => {
      const item = document.createElement('li');
      item.className = 'bar-row';
      const label = document.createElement('span');
      label.className = 'bar-label';
      label.textContent = row.label;
      const track = document.createElement('span');
      track.className = 'bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.className = 'bar-fill';
      fill.style.inlineSize = `${max > 0 ? Math.max(0, (row.value / max) * 100) : 0}%`;
      track.appendChild(fill);
      const value = document.createElement('span');
      value.className = 'bar-value';
      value.textContent = row.display;
      item.append(label, track, value);
      if (row.note) item.title = row.note;
      list.appendChild(item);
    });
    host.appendChild(list);
  }

  window.villwickCharts = { lineChart, barList, niceMax };
});
