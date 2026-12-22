/**
 * One uPlot line chart against mission time, plus what uPlot does not draw itself: event
 * reference lines and the playback cursor. Plain functions (no React) so the chart's mutable
 * state stays outside components; ./TimeChart.tsx owns the lifecycle.
 */
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

export const CHART_SYNC_KEY = 'flight-dashboard';

/** Chart roles; values from the dark palette in index.css. */
const COLORS = {
  series: '#338ced',
  axis: '#8b98a9',
  grid: '#1f2937',
  marker: '#8b98a9',
  cursor: '#e6edf3',
};

const LABEL_GAP = 3;
const LABEL_ROWS = 3;

/**
 * Stacks marker labels: each goes in the first row where it does not overlap the previous
 * label, or is left out (the marker line stays; the dashboard's event list names it).
 * `rowEnds` holds each row's right edge and is updated. Returns the row, or null.
 */
export function labelRow(rowEnds: number[], x: number, labelWidth: number): number | null {
  for (let row = 0; row < LABEL_ROWS; row++) {
    const end = rowEnds[row] ?? -Infinity;
    if (x > end) {
      rowEnds[row] = x + labelWidth + 2 * LABEL_GAP * uPlot.pxRatio;
      return row;
    }
  }
  return null;
}

export interface ChartMarker {
  /** Mission time (s since the first sample). */
  x: number;
  label: string;
}

export interface TimeChartOptions {
  title: string;
  width: number;
  height: number;
  /** Formats a y value for the axis, e.g. with the unit's decimals. */
  formatY: (value: number) => string;
  /** Called with the mission time under the pointer when the plot is clicked. */
  onSeek: (x: number) => void;
  /** Called with the hovered point's index, or null when the pointer leaves. */
  onHover: (index: number | null) => void;
}

export interface TimeChartHandle {
  setData: (x: ArrayLike<number>, y: ArrayLike<number>) => void;
  setMarkers: (markers: readonly ChartMarker[]) => void;
  /** Moves the playback cursor (mission time), or hides it with null. */
  setCursor: (x: number | null) => void;
  setSize: (width: number, height: number) => void;
  destroy: () => void;
}

/** uPlot draws `null` as a gap; NaN would break its scale ranging. */
export function toPlotValues(y: ArrayLike<number>): (number | null)[] {
  return Array.from(y, (v) => (Number.isFinite(v) ? v : null));
}

export function createTimeChart(
  container: HTMLElement,
  options: TimeChartOptions,
): TimeChartHandle {
  let markers: readonly ChartMarker[] = [];
  let cursorX: number | null = null;
  const cursorLine = document.createElement('div');
  cursorLine.className = 'chart-cursor';
  cursorLine.style.background = COLORS.cursor;

  /** Positions the playback cursor; uPlot applies data and sizes in a microtask, so this
   * also runs from the draw hook, once the scales are current. */
  const placeCursor = (u: uPlot) => {
    const pos = cursorX === null ? Number.NaN : u.valToPos(cursorX, 'x');
    // bbox is in canvas pixels; the overlay (and pos) in CSS pixels.
    const width = u.bbox.width / uPlot.pxRatio;
    const visible = Number.isFinite(pos) && pos >= 0 && pos <= width;
    cursorLine.style.display = visible ? 'block' : 'none';
    if (visible) cursorLine.style.left = `${String(pos)}px`;
  };

  const drawMarkers = (u: uPlot) => {
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    ctx.save();
    ctx.strokeStyle = COLORS.marker;
    ctx.fillStyle = COLORS.marker;
    ctx.lineWidth = 1.5 * uPlot.pxRatio;
    ctx.setLineDash([6 * uPlot.pxRatio, 4 * uPlot.pxRatio]);
    ctx.font = `${String(11 * uPlot.pxRatio)}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left'; // uPlot leaves it as its axes last set it
    const rowEnds: number[] = [];
    for (const marker of markers) {
      const px = u.valToPos(marker.x, 'x', true);
      if (px < left || px > left + width) continue;
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + height);
      ctx.stroke();
      const placed = labelRow(rowEnds, px, ctx.measureText(marker.label).width);
      if (placed !== null) {
        ctx.fillText(
          marker.label,
          px + LABEL_GAP * uPlot.pxRatio,
          top + (2 + placed * 13) * uPlot.pxRatio,
        );
      }
    }
    ctx.restore();
  };

  const plot = new uPlot(
    {
      width: options.width,
      height: options.height,
      legend: { show: false },
      scales: { x: { time: false } },
      cursor: {
        sync: { key: CHART_SYNC_KEY },
        // No drag-to-zoom. uPlot also swallows a click it thinks ended a drag (any pointer
        // movement between press and release); every click here should seek instead.
        drag: { x: false, y: false, setScale: false, click: () => undefined },
        points: { show: true, size: 8, fill: COLORS.series },
        y: false,
      },
      series: [
        {},
        {
          label: options.title,
          stroke: COLORS.series,
          width: 2,
          points: { show: false },
        },
      ],
      axes: [
        {
          stroke: COLORS.axis,
          grid: { stroke: COLORS.grid, width: 1 },
          ticks: { stroke: COLORS.grid, width: 1 },
          values: (_u, splits) => splits.map((s) => `${String(s)} s`),
        },
        {
          stroke: COLORS.axis,
          size: 64,
          grid: { stroke: COLORS.grid, width: 1 },
          ticks: { stroke: COLORS.grid, width: 1 },
          values: (_u, splits) => splits.map(options.formatY),
        },
      ],
      hooks: {
        draw: [drawMarkers, placeCursor],
        setCursor: [
          (u) => {
            options.onHover(u.cursor.idx ?? null);
          },
        ],
      },
    },
    [[], []],
    container,
  );

  plot.over.appendChild(cursorLine);

  const onClick = (event: MouseEvent) => {
    options.onSeek(plot.posToVal(event.offsetX, 'x'));
  };
  plot.over.addEventListener('click', onClick);

  return {
    setData: (x, y) => {
      plot.setData([Array.from(x), toPlotValues(y)]);
    },
    setMarkers: (next) => {
      markers = next;
      plot.redraw(false, false);
    },
    setCursor: (x) => {
      cursorX = x;
      placeCursor(plot);
    },
    setSize: (width, height) => {
      plot.setSize({ width, height });
    },
    destroy: () => {
      plot.over.removeEventListener('click', onClick);
      plot.destroy();
    },
  };
}
