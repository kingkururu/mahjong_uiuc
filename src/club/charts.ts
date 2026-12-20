/**
 * Small SVG charts for the Club tab. Charts are drawn at the container's real pixel width
 * (and redrawn when it changes) so text stays readable on phones.
 */
import { create } from "../ui";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
  text = "",
): SVGElementTagNameMap[K] {
  const created = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attributes)) {
    created.setAttribute(name, String(value));
  }
  if (text) created.textContent = text;
  return created;
}

/** Redraws `draw` whenever the container's width changes. */
function drawAtWidth(container: HTMLElement, draw: (width: number) => SVGSVGElement): void {
  let lastWidth = 0;
  const redraw = () => {
    const width = Math.floor(container.clientWidth);
    if (width > 0 && width !== lastWidth) {
      lastWidth = width;
      container.querySelector("svg")?.remove();
      container.prepend(draw(width));
    }
  };
  // Redraw on the next frame: redrawing inside the resize notice can change the size again, which
  // browsers report as a "ResizeObserver loop" warning (and a wasted extra redraw).
  let pending = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(redraw);
  }).observe(container);
  redraw();
}

/** A tooltip box positioned inside a chart container. */
function createTooltip(container: HTMLElement): { show: (x: number, y: number, lines: string[]) => void; hide: () => void } {
  const tooltip = create("div", "chart-tooltip");
  tooltip.hidden = true;
  container.append(tooltip);
  return {
    show(x, y, lines) {
      tooltip.replaceChildren(...lines.map((line, index) => create("div", index === 0 ? "chart-tooltip-title" : "", line)));
      tooltip.hidden = false;
      const left = Math.max(0, Math.min(x - tooltip.offsetWidth / 2, container.clientWidth - tooltip.offsetWidth));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${Math.max(0, y - tooltip.offsetHeight - 12)}px`;
    },
    hide() {
      tooltip.hidden = true;
    },
  };
}

function chartContainer(ariaLabel: string): HTMLElement {
  const container = create("div", "chart-box");
  container.setAttribute("role", "img");
  container.setAttribute("aria-label", ariaLabel);
  return container;
}

function niceStep(range: number): number {
  const rough = range / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? power * 10;
}

// ---- Columns ----

export interface ColumnChartOptions {
  values: number[];
  /** Label under each column. Long lists only label some columns. */
  labels: string[];
  tooltips: string[][];
  /** Text above each column; omit to leave columns unlabeled. */
  formatValue?: (value: number) => string;
  /** A dashed reference line (e.g. 0.25 for an even placement share). */
  reference?: number;
  /** Top of the scale; defaults to the largest value. */
  maxValue?: number;
  ariaLabel: string;
}

export function columnChart(options: ColumnChartOptions): HTMLElement {
  const { values, labels, tooltips, formatValue, reference, ariaLabel } = options;
  const container = chartContainer(ariaLabel);
  const tooltip = createTooltip(container);
  const maxValue = Math.max(options.maxValue ?? 0, ...values, reference ?? 0) || 1;

  drawAtWidth(container, (width) => {
    const height = 180;
    const margin = { top: formatValue ? 22 : 10, bottom: 26, left: 8, right: 8 };
    const plotHeight = height - margin.top - margin.bottom;
    const slot = (width - margin.left - margin.right) / values.length;
    const barWidth = Math.max(4, Math.min(24, slot * 0.6));
    const y = (value: number) => margin.top + plotHeight * (1 - value / maxValue);
    // Label every column when there's room, otherwise every few.
    const labelEvery = Math.max(1, Math.ceil(values.length / Math.max(1, Math.floor(width / 60))));

    const svg = svgElement("svg", { width, height, class: "chart-svg" });
    svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(0), y2: y(0), class: "chart-axis" }));
    if (reference !== undefined) {
      svg.append(
        svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(reference), y2: y(reference), class: "chart-reference" }),
      );
    }
    values.forEach((value, index) => {
      const centerX = margin.left + slot * (index + 0.5);
      const top = y(value);
      const barHeight = y(0) - top;
      // Rounded top, square at the baseline.
      const radius = Math.min(4, barHeight, barWidth / 2);
      const left = centerX - barWidth / 2;
      if (barHeight > 0) {
        svg.append(
          svgElement("path", {
            d: `M${left},${y(0)} V${top + radius} Q${left},${top} ${left + radius},${top} H${left + barWidth - radius} Q${left + barWidth},${top} ${left + barWidth},${top + radius} V${y(0)} Z`,
            class: "chart-bar",
          }),
        );
      }
      if (formatValue) {
        svg.append(svgElement("text", { x: centerX, y: top - 6, "text-anchor": "middle", class: "chart-value" }, formatValue(value)));
      }
      if (index % labelEvery === 0) {
        svg.append(svgElement("text", { x: centerX, y: height - 8, "text-anchor": "middle", class: "chart-label" }, labels[index]));
      }
      const hitArea = svgElement("rect", { x: centerX - slot / 2, y: margin.top, width: slot, height: plotHeight, class: "chart-hit" });
      const showTip = () => tooltip.show(centerX, top, tooltips[index]);
      hitArea.addEventListener("pointerenter", showTip);
      hitArea.addEventListener("pointerdown", showTip);
      hitArea.addEventListener("pointerleave", tooltip.hide);
      svg.append(hitArea);
    });
    return svg;
  });
  return container;
}

// ---- Lines ----

export interface LineChartOptions {
  values: number[];
  tooltips: string[][];
  ariaLabel: string;
  /** Fixed scale [low, high]; defaults to fit the values and zero. */
  domain?: [number, number];
  /** Draw low values at the top (for placements, where 1st is best). */
  invert?: boolean;
  /** Axis values to label; defaults to evenly spaced round numbers. */
  ticks?: number[];
  formatTick?: (value: number) => string;
  /** A dashed reference line, e.g. 2.5 for an average placement. */
  reference?: number;
  /** Shade between the line and zero. */
  area?: boolean;
}

export function lineChart(options: LineChartOptions): HTMLElement {
  const { values, tooltips, ariaLabel, invert = false, reference, area = false } = options;
  const formatTick = options.formatTick ?? ((value: number) => Math.round(value).toLocaleString("en-US"));
  const container = chartContainer(ariaLabel);
  const tooltip = createTooltip(container);

  let [low, high] = options.domain ?? [Math.min(0, ...values), Math.max(0, ...values)];
  let ticks = options.ticks;
  if (!ticks) {
    const step = niceStep(Math.max(1, high - low));
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step || step;
    ticks = [];
    for (let tick = low; tick <= high + step / 2; tick += step) ticks.push(tick);
  }
  const tickValues = ticks;

  drawAtWidth(container, (width) => {
    const height = 200;
    const margin = { top: 16, bottom: 28, left: 48, right: 16 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const x = (index: number) => margin.left + (values.length <= 1 ? plotWidth / 2 : (plotWidth * index) / (values.length - 1));
    const fraction = (value: number) => (value - low) / (high - low);
    const y = (value: number) => margin.top + plotHeight * (invert ? fraction(value) : 1 - fraction(value));

    const svg = svgElement("svg", { width, height, class: "chart-svg" });
    for (const tick of tickValues) {
      svg.append(
        svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: tick === 0 ? "chart-axis" : "chart-grid" }),
        svgElement("text", { x: margin.left - 6, y: y(tick) + 4, "text-anchor": "end", class: "chart-label" }, formatTick(tick)),
      );
    }
    if (reference !== undefined) {
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(reference), y2: y(reference), class: "chart-reference" }));
    }
    svg.append(
      svgElement("text", { x: margin.left, y: height - 8, class: "chart-label" }, "Game 1"),
      svgElement("text", { x: width - margin.right, y: height - 8, "text-anchor": "end", class: "chart-label" }, `Game ${values.length}`),
    );
    const linePath = values.map((value, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(value)}`).join(" ");
    if (area && values.length > 0) {
      svg.append(svgElement("path", { d: `${linePath} L${x(values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`, class: "chart-area" }));
    }
    svg.append(svgElement("path", { d: linePath, class: "chart-line" }));
    if (values.length > 0) {
      svg.append(svgElement("circle", { cx: x(values.length - 1), cy: y(values.at(-1)!), r: 4, class: "chart-dot" }));
    }

    const crosshair = svgElement("line", { y1: margin.top, y2: margin.top + plotHeight, class: "chart-crosshair", visibility: "hidden" });
    const marker = svgElement("circle", { r: 5, class: "chart-dot", visibility: "hidden" });
    const hitArea = svgElement("rect", { x: margin.left, y: 0, width: plotWidth, height, class: "chart-hit" });
    const track = (event: PointerEvent) => {
      const bounds = svg.getBoundingClientRect();
      const ratio = (event.clientX - bounds.left - margin.left) / plotWidth;
      const index = Math.min(values.length - 1, Math.max(0, Math.round(ratio * (values.length - 1))));
      if (values[index] === undefined) return;
      crosshair.setAttribute("x1", String(x(index)));
      crosshair.setAttribute("x2", String(x(index)));
      crosshair.setAttribute("visibility", "visible");
      marker.setAttribute("cx", String(x(index)));
      marker.setAttribute("cy", String(y(values[index])));
      marker.setAttribute("visibility", "visible");
      tooltip.show(x(index), y(values[index]), tooltips[index]);
    };
    hitArea.addEventListener("pointermove", track);
    hitArea.addEventListener("pointerdown", track);
    hitArea.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      marker.setAttribute("visibility", "hidden");
      tooltip.hide();
    });
    svg.append(crosshair, marker, hitArea);
    return svg;
  });
  return container;
}

// ---- Two players at once ----

export interface Series {
  name: string;
  /**
   * "series-1" (blue), "series-2" (orange), "series-3" (green), or "series-ink" (the text color,
   * used for "you" when four lines are shown; four hues can't all stay distinct in dark mode).
   */
  colorClass: "series-1" | "series-2" | "series-3" | "series-ink";
}

/** A legend: a colored key beside each name (the text itself stays in the text color). */
function legend(series: Series[]): HTMLElement {
  const container = create("div", "chart-legend");
  for (const entry of series) {
    const item = create("span", "chart-legend-item");
    item.append(create("span", `chart-legend-key ${entry.colorClass}`), entry.name);
    container.append(item);
  }
  return container;
}

export interface DatedSeries extends Series {
  /** Points in date order; x is a time in milliseconds. */
  points: { x: number; y: number; tooltip: string }[];
}

export interface DatedLineChartOptions {
  series: DatedSeries[];
  ariaLabel: string;
  domain?: [number, number];
  invert?: boolean;
  ticks?: number[];
  formatTick?: (value: number) => string;
  formatDate: (time: number) => string;
  reference?: number;
}

/** Lines for several players over the same dates, with one shared hover readout. */
export function datedLineChart(options: DatedLineChartOptions): HTMLElement {
  const { series, ariaLabel, invert = false, reference, formatDate } = options;
  const wrapper = create("div");
  const container = chartContainer(ariaLabel);
  wrapper.append(legend(series), container);
  const tooltip = createTooltip(container);
  const formatTick = options.formatTick ?? ((value: number) => Math.round(value).toLocaleString("en-US"));

  const allPoints = series.flatMap((entry) => entry.points);
  const xs = allPoints.map((point) => point.x);
  const ys = allPoints.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  let [low, high] = options.domain ?? [Math.min(0, ...ys), Math.max(0, ...ys)];
  let ticks = options.ticks;
  if (!ticks) {
    const step = niceStep(Math.max(1, high - low));
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step || step;
    ticks = [];
    for (let tick = low; tick <= high + step / 2; tick += step) ticks.push(tick);
  }
  const tickValues = ticks;

  drawAtWidth(container, (width) => {
    const height = 220;
    const margin = { top: 16, bottom: 28, left: 48, right: 16 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const x = (time: number) => margin.left + (maxX === minX ? plotWidth / 2 : (plotWidth * (time - minX)) / (maxX - minX));
    const fraction = (value: number) => (value - low) / (high - low);
    const y = (value: number) => margin.top + plotHeight * (invert ? fraction(value) : 1 - fraction(value));

    const svg = svgElement("svg", { width, height, class: "chart-svg" });
    for (const tick of tickValues) {
      svg.append(
        svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: tick === 0 ? "chart-axis" : "chart-grid" }),
        svgElement("text", { x: margin.left - 6, y: y(tick) + 4, "text-anchor": "end", class: "chart-label" }, formatTick(tick)),
      );
    }
    if (reference !== undefined) {
      svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(reference), y2: y(reference), class: "chart-reference" }));
    }
    svg.append(
      svgElement("text", { x: margin.left, y: height - 8, class: "chart-label" }, formatDate(minX)),
      svgElement("text", { x: width - margin.right, y: height - 8, "text-anchor": "end", class: "chart-label" }, formatDate(maxX)),
    );
    const markers = series.map((entry) => {
      if (entry.points.length > 0) {
        const path = entry.points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.x)},${y(point.y)}`).join(" ");
        const last = entry.points.at(-1)!;
        svg.append(
          svgElement("path", { d: path, class: `chart-line ${entry.colorClass}` }),
          svgElement("circle", { cx: x(last.x), cy: y(last.y), r: 4, class: `chart-dot ${entry.colorClass}` }),
        );
      }
      return svgElement("circle", { r: 5, class: `chart-dot ${entry.colorClass}`, visibility: "hidden" });
    });

    const crosshair = svgElement("line", { y1: margin.top, y2: margin.top + plotHeight, class: "chart-crosshair", visibility: "hidden" });
    const hitArea = svgElement("rect", { x: margin.left, y: 0, width: plotWidth, height, class: "chart-hit" });
    const track = (event: PointerEvent) => {
      const bounds = svg.getBoundingClientRect();
      const time = minX + ((event.clientX - bounds.left - margin.left) / plotWidth) * (maxX - minX);
      const lines: string[] = [formatDate(time)];
      let anchorY = margin.top + plotHeight;
      series.forEach((entry, index) => {
        // Each player's latest point on or before the hovered date.
        const point = [...entry.points].reverse().find((candidate) => candidate.x <= time) ?? entry.points[0];
        if (!point) return;
        markers[index].setAttribute("cx", String(x(point.x)));
        markers[index].setAttribute("cy", String(y(point.y)));
        markers[index].setAttribute("visibility", "visible");
        anchorY = Math.min(anchorY, y(point.y));
        lines.push(`${entry.name}: ${point.tooltip}`);
      });
      const crossX = Math.min(Math.max(event.clientX - bounds.left, margin.left), margin.left + plotWidth);
      crosshair.setAttribute("x1", String(crossX));
      crosshair.setAttribute("x2", String(crossX));
      crosshair.setAttribute("visibility", "visible");
      tooltip.show(crossX, anchorY, lines);
    };
    hitArea.addEventListener("pointermove", track);
    hitArea.addEventListener("pointerdown", track);
    hitArea.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      for (const marker of markers) marker.setAttribute("visibility", "hidden");
      tooltip.hide();
    });
    svg.append(crosshair, ...markers, hitArea);
    return svg;
  });
  return wrapper;
}

// ---- Distributions ----

export interface HistogramChartOptions {
  bins: { from: number; to: number; items: string[] }[];
  formatEdge: (value: number) => string;
  /** Word for what's being counted, e.g. "player" or "game". */
  noun: string;
  /** List the items (e.g. player names) in the tooltip. */
  listItems: boolean;
  /** Mark one value, e.g. the viewer's own stat. */
  marker?: { value: number; label: string };
  /** Dashed vertical lines, e.g. the club median or the 25,000 starting score (explain them in the text above). */
  references?: number[];
  /** Which way is better, shown as an arrow under the axis. */
  better?: "higher" | "lower";
  /** Color each column by the 1–7 safety-style scale (1 best, 7 worst); omit for one color. */
  toneOf?: (from: number, to: number) => number;
  ariaLabel: string;
}

const TOOLTIP_ITEMS = 8;

/** Columns showing how many players (or games) fall in each range of a stat. */
export function histogramChart(options: HistogramChartOptions): HTMLElement {
  const { bins, formatEdge, noun, listItems, marker, references = [], better, toneOf, ariaLabel } = options;
  const container = chartContainer(ariaLabel);
  const tooltip = createTooltip(container);
  const maxCount = Math.max(1, ...bins.map((bin) => bin.items.length));
  const low = bins[0]?.from ?? 0;
  const high = bins.at(-1)?.to ?? 1;
  const markerBin = marker ? bins.findIndex((bin, index) => marker.value >= bin.from && (marker.value < bin.to || index === bins.length - 1)) : -1;
  const plural = (count: number) => `${count} ${noun}${count === 1 ? "" : "s"}`;

  drawAtWidth(container, (width) => {
    const height = 200;
    // Extra room on top so the marker label sits above the count labels.
    const margin = { top: marker ? 40 : 18, bottom: better ? 44 : 28, left: 8, right: 8 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const x = (value: number) => margin.left + (plotWidth * (value - low)) / (high - low || 1);
    const y = (count: number) => margin.top + plotHeight * (1 - count / maxCount);
    const svg = svgElement("svg", { width, height, class: "chart-svg" });
    svg.append(svgElement("line", { x1: margin.left, x2: width - margin.right, y1: y(0), y2: y(0), class: "chart-axis" }));

    // Label edges at round multiples (e.g. every 50k, every 0.4), as many as fit without colliding.
    const maxLabels = Math.max(2, Math.floor(width / 56));
    const binWidth = bins.length > 0 ? bins[0].to - bins[0].from : 1;
    const labelStep =
      [1, 2, 4, 5, 10, 20, 25, 50, 100].map((multiple) => multiple * binWidth).find((step) => (high - low) / step + 1 <= maxLabels + 1e-6) ??
      high - low;
    for (const edge of [...bins.map((bin) => bin.from), high]) {
      const steps = edge / labelStep;
      if (Math.abs(steps - Math.round(steps)) > 1e-6) continue;
      svg.append(svgElement("text", { x: x(edge), y: y(0) + 16, "text-anchor": "middle", class: "chart-label" }, formatEdge(edge)));
    }

    // Count labels are added last so marker and median lines never cover them.
    const countLabels: SVGTextElement[] = [];
    bins.forEach((bin, index) => {
      const left = x(bin.from) + 1;
      const barWidth = Math.max(1, x(bin.to) - x(bin.from) - 2);
      const count = bin.items.length;
      const top = y(count);
      const barHeight = y(0) - top;
      const radius = Math.min(4, barHeight, barWidth / 2);
      const highlighted = index === markerBin;
      if (barHeight > 0) {
        svg.append(
          svgElement("path", {
            d: `M${left},${y(0)} V${top + radius} Q${left},${top} ${left + radius},${top} H${left + barWidth - radius} Q${left + barWidth},${top} ${left + barWidth},${top + radius} V${y(0)} Z`,
            class: toneOf
              ? `chart-bar chart-bar-tone${highlighted ? " chart-bar-marked" : ""}`
              : highlighted
                ? "chart-bar"
                : "chart-bar chart-bar-muted",
            ...(toneOf ? { style: `fill: var(--rank-${toneOf(bin.from, bin.to)})` } : {}),
          }),
        );
        if (barWidth >= 14) {
          countLabels.push(svgElement("text", { x: left + barWidth / 2, y: top - 4, "text-anchor": "middle", class: "chart-value chart-value-small" }, String(count)));
        }
      }
      const hitArea = svgElement("rect", { x: x(bin.from), y: margin.top, width: x(bin.to) - x(bin.from), height: plotHeight, class: "chart-hit" });
      const showTip = () => {
        const lines = [`${formatEdge(bin.from)} to ${formatEdge(bin.to)}`, plural(count)];
        if (listItems && count > 0) {
          lines.push(bin.items.slice(0, TOOLTIP_ITEMS).join(", ") + (count > TOOLTIP_ITEMS ? `, +${count - TOOLTIP_ITEMS} more` : ""));
        }
        tooltip.show(left + barWidth / 2, top, lines);
      };
      hitArea.addEventListener("pointerenter", showTip);
      hitArea.addEventListener("pointerdown", showTip);
      hitArea.addEventListener("pointerleave", tooltip.hide);
      svg.append(hitArea);
    });

    for (const reference of references) {
      const position = x(reference);
      svg.append(svgElement("line", { x1: position, x2: position, y1: margin.top - 4, y2: y(0), class: "chart-reference" }));
    }
    if (marker) {
      const position = x(marker.value);
      const anchor = position > width - 60 ? "end" : position < 60 ? "start" : "middle";
      svg.append(
        svgElement("line", { x1: position, x2: position, y1: margin.top - 14, y2: y(0), class: "chart-marker" }),
        svgElement("text", { x: position, y: 12, "text-anchor": anchor, class: "chart-value chart-value-small" }, marker.label),
      );
    }
    svg.append(...countLabels);
    if (better) {
      const text = better === "higher" ? "better →" : "← better";
      svg.append(
        svgElement(
          "text",
          { x: better === "higher" ? width - margin.right : margin.left, y: height - 6, "text-anchor": better === "higher" ? "end" : "start", class: "chart-label" },
          text,
        ),
      );
    }
    return svg;
  });
  return container;
}

// ---- Placement pies ----

export interface PieSlice {
  /** e.g. "1st" */
  label: string;
  value: number;
  /** Text for screen readers and the legend, e.g. "20% · 25 games". */
  description: string;
}

export interface PieChartOptions {
  slices: PieSlice[];
  /** Selected slice index, or null. */
  selected: number | null;
  /** Called with the clicked slice, or null when the selected slice is clicked again. */
  onSelect: (index: number | null) => void;
  /** Big and small text in the middle of the ring for the selected slice (or the whole chart). */
  center: (selected: number | null) => [string, string];
  ariaLabel: string;
  /** Diameter in pixels. */
  size?: number;
}

/** Point on a circle around (0, 0); angle 0 is straight up, going clockwise. */
function onCircle(radius: number, angle: number): [number, number] {
  return [radius * Math.sin(angle), -radius * Math.cos(angle)];
}

/** A clickable ring chart of the four placements, with a legend that also selects. */
export function pieChart(options: PieChartOptions): HTMLElement {
  const { slices, selected, onSelect, center, ariaLabel, size = 190 } = options;
  const wrapper = create("div", "pie");
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const outer = size / 2 - 8;
  const inner = outer * 0.58;
  const svg = svgElement("svg", { viewBox: `${-size / 2} ${-size / 2} ${size} ${size}`, width: size, height: size, class: "pie-svg", role: "group", "aria-label": ariaLabel });

  const choose = (index: number) => onSelect(selected === index ? null : index);
  let start = 0;
  slices.forEach((slice, index) => {
    if (slice.value <= 0 || total === 0) return;
    const sweep = (slice.value / total) * Math.PI * 2;
    const end = start + sweep;
    const middle = start + sweep / 2;
    // The selected slice moves out a little so it stands apart.
    const [shiftX, shiftY] = selected === index ? onCircle(6, middle) : [0, 0];
    const large = sweep > Math.PI ? 1 : 0;
    const path =
      sweep >= Math.PI * 2 - 1e-6
        ? // A single slice covering everything is drawn as a full ring.
          `M0,${-outer} A${outer},${outer} 0 1 1 0,${outer} A${outer},${outer} 0 1 1 0,${-outer} M0,${-inner} A${inner},${inner} 0 1 0 0,${inner} A${inner},${inner} 0 1 0 0,${-inner} Z`
        : (() => {
            const [x1, y1] = onCircle(outer, start);
            const [x2, y2] = onCircle(outer, end);
            const [x3, y3] = onCircle(inner, end);
            const [x4, y4] = onCircle(inner, start);
            return `M${x1},${y1} A${outer},${outer} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${inner},${inner} 0 ${large} 0 ${x4},${y4} Z`;
          })();
    const sliceElement = svgElement("path", {
      d: path,
      transform: `translate(${shiftX} ${shiftY})`,
      class: `pie-slice place-fill-${index + 1}${selected !== null && selected !== index ? " pie-dimmed" : ""}`,
      role: "button",
      tabindex: 0,
      "aria-pressed": String(selected === index),
      "aria-label": `${slice.label} place: ${slice.description}`,
      "fill-rule": "evenodd",
    });
    sliceElement.addEventListener("click", () => choose(index));
    sliceElement.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose(index);
      }
    });
    svg.append(sliceElement);
    // Label slices big enough to fit their name.
    if (sweep > 0.45) {
      const [labelX, labelY] = onCircle((outer + inner) / 2, middle);
      svg.append(
        svgElement("text", { x: labelX + shiftX, y: labelY + shiftY + 4, "text-anchor": "middle", class: `pie-label place-text-${index + 1}` }, slice.label),
      );
    }
    start = end;
  });
  const [big, small] = center(selected);
  svg.append(
    svgElement("text", { x: 0, y: 2, "text-anchor": "middle", class: "pie-center-big" }, big),
    svgElement("text", { x: 0, y: 20, "text-anchor": "middle", class: "pie-center-small" }, small),
  );

  const legend = create("ul", "pie-legend");
  slices.forEach((slice, index) => {
    const item = create("li");
    const button = create("button", selected === index ? "pie-legend-item pie-legend-selected" : "pie-legend-item");
    button.type = "button";
    button.setAttribute("aria-pressed", String(selected === index));
    button.append(create("span", `pie-swatch place-fill-${index + 1}`), create("span", "pie-legend-label", slice.label), create("span", "pie-legend-value", slice.description));
    button.addEventListener("click", () => choose(index));
    item.append(button);
    legend.append(item);
  });
  wrapper.append(svg, legend);
  return wrapper;
}

// ---- Scatter ----

export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
  /** Drawn bigger, in the accent color, with its label shown. */
  highlight?: boolean;
}

export interface ScatterChartOptions {
  points: ScatterPoint[];
  /** Dashed lines through the club's middle, splitting the chart into quadrants. */
  xMiddle: number;
  yMiddle: number;
  /** Corner labels: top-left, top-right, bottom-left, bottom-right. */
  corners: [string, string, string, string];
  /** A class per quadrant (same order as corners) that sets its color, and which quadrant to shade strongest. */
  cornerClasses?: [string, string, string, string];
  activeCorner?: number;
  xLabel: string;
  yLabel: string;
  /** What "up" means, shown above the chart (e.g. "↑ Fewer 4th places"). */
  upLabel: string;
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  /** Put low y values at the top (e.g. fewer 4th places is better). */
  invertY?: boolean;
  ariaLabel: string;
}

/** Players as dots on two stats, split into four labeled corners by the club's middle. */
export function scatterChart(options: ScatterChartOptions): HTMLElement {
  const { points, xMiddle, yMiddle, corners, cornerClasses, activeCorner, xLabel, yLabel, upLabel, formatX, formatY, invertY = false, ariaLabel } = options;
  const container = chartContainer(ariaLabel);
  const tooltip = createTooltip(container);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const pad = (low: number, high: number) => {
    const room = (high - low || 0.1) * 0.08;
    return [low - room, high + room];
  };
  const [xLow, xHigh] = pad(Math.min(...xs, xMiddle), Math.max(...xs, xMiddle));
  const [yLow, yHigh] = pad(Math.min(...ys, yMiddle), Math.max(...ys, yMiddle));

  drawAtWidth(container, (width) => {
    const height = Math.min(360, Math.max(260, width * 0.8));
    const margin = { top: 14, right: 12, bottom: 34, left: 14 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const x = (value: number) => margin.left + (plotWidth * (value - xLow)) / (xHigh - xLow);
    const y = (value: number) => {
      const share = (value - yLow) / (yHigh - yLow);
      return margin.top + plotHeight * (invertY ? share : 1 - share);
    };
    const svg = svgElement("svg", { width, height, class: "chart-svg" });
    // The club's middle splits the chart into four boxes, one per style, each tinted in its color.
    const splitX = x(xMiddle);
    const splitY = y(yMiddle);
    const boxes = [
      { left: margin.left, top: margin.top, right: splitX, bottom: splitY },
      { left: splitX, top: margin.top, right: margin.left + plotWidth, bottom: splitY },
      { left: margin.left, top: splitY, right: splitX, bottom: margin.top + plotHeight },
      { left: splitX, top: splitY, right: margin.left + plotWidth, bottom: margin.top + plotHeight },
    ];
    boxes.forEach((box, index) => {
      const classes = ["scatter-quadrant", cornerClasses?.[index] ?? "", index === activeCorner ? "scatter-quadrant-active" : ""].filter(Boolean).join(" ");
      svg.append(svgElement("rect", { x: box.left, y: box.top, width: Math.max(0, box.right - box.left), height: Math.max(0, box.bottom - box.top), class: classes }));
    });
    svg.append(svgElement("rect", { x: margin.left, y: margin.top, width: plotWidth, height: plotHeight, class: "scatter-frame" }));
    svg.append(
      svgElement("line", { x1: x(xMiddle), x2: x(xMiddle), y1: margin.top, y2: margin.top + plotHeight, class: "chart-reference" }),
      svgElement("line", { x1: margin.left, x2: margin.left + plotWidth, y1: y(yMiddle), y2: y(yMiddle), class: "chart-reference" }),
    );
    const corner = (index: number, left: boolean, top: boolean) =>
      svgElement(
        "text",
        {
          x: left ? margin.left + 6 : margin.left + plotWidth - 6,
          y: top ? margin.top + 16 : margin.top + plotHeight - 8,
          "text-anchor": left ? "start" : "end",
          class: ["scatter-corner", cornerClasses?.[index] ?? ""].filter(Boolean).join(" "),
        },
        corners[index],
      );
    svg.append(corner(0, true, true), corner(1, false, true), corner(2, true, false), corner(3, false, false));
    svg.append(
      svgElement("text", { x: margin.left + plotWidth / 2, y: height - 8, "text-anchor": "middle", class: "chart-label" }, `${xLabel} →`),
    );
    // Others first, so the highlighted dot sits on top.
    for (const point of [...points].sort((first, second) => Number(first.highlight ?? false) - Number(second.highlight ?? false))) {
      const dot = svgElement("circle", { cx: x(point.x), cy: y(point.y), r: point.highlight ? 8 : 4.5, class: point.highlight ? "scatter-dot scatter-dot-highlight" : "scatter-dot" });
      const show = () => tooltip.show(x(point.x), y(point.y), [point.label, `${xLabel}: ${formatX(point.x)}`, `${yLabel}: ${formatY(point.y)}`]);
      dot.addEventListener("pointerenter", show);
      dot.addEventListener("pointerdown", show);
      dot.addEventListener("pointerleave", tooltip.hide);
      svg.append(dot);
      if (point.highlight) {
        const anchor = x(point.x) > width - 80 ? "end" : "start";
        svg.append(svgElement("text", { x: x(point.x) + (anchor === "end" ? -12 : 12), y: y(point.y) + 4, "text-anchor": anchor, class: "scatter-label" }, point.label));
      }
    }
    return svg;
  });
  const wrapper = create("div", "scatter-wrapper");
  wrapper.append(create("span", "scatter-y-label", upLabel), container);
  return wrapper;
}
