import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DisplayUnit } from '../flight/displayUnits.ts';
import { formatValue } from '../flight/displayUnits.ts';
import { createTimeChart, type ChartMarker, type TimeChartHandle } from './uplotChart.ts';

const CHART_HEIGHT = 150;

interface TimeChartProps {
  title: string;
  unit: DisplayUnit;
  /** Mission time (s), decimated. */
  x: Float64Array;
  /** SI values matching x. */
  y: Float64Array;
  markers: readonly ChartMarker[];
  /** Playback time as mission time (s). */
  cursor: number;
  onSeek: (missionTime: number) => void;
  /** Text alternative: what the chart shows, e.g. its range. */
  description: string;
}

function axisFormatter(unit: DisplayUnit) {
  return (value: number) =>
    value.toLocaleString('en-US', { maximumFractionDigits: Math.max(0, unit.digits - 1) });
}

/** A line chart with event markers and the playback cursor; click to seek. */
export function TimeChart({
  title,
  unit,
  x,
  y,
  markers,
  cursor,
  onSeek,
  description,
}: TimeChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<TimeChartHandle | null>(null);
  const seek = useRef(onSeek);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    seek.current = onSeek;
  }, [onSeek]);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const handle = createTimeChart(element, {
      title,
      width: Math.max(element.clientWidth, 200),
      height: CHART_HEIGHT,
      formatY: axisFormatter(unit),
      onSeek: (t) => {
        seek.current(t);
      },
      onHover: setHovered,
    });
    chart.current = handle;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            handle.setSize(Math.max(element.clientWidth, 200), CHART_HEIGHT);
          });
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      handle.destroy();
      chart.current = null;
    };
  }, [title, unit]);

  useEffect(() => {
    chart.current?.setData(
      x,
      Float64Array.from(y, (v) => v * unit.scale),
    );
  }, [x, y, unit]);

  useEffect(() => {
    chart.current?.setMarkers(markers);
  }, [markers]);

  useEffect(() => {
    chart.current?.setCursor(cursor);
  }, [cursor]);

  const hoveredText =
    hovered === null || hovered >= x.length
      ? null
      : `T+${(x[hovered] as number).toFixed(1)} s: ${formatValue(y[hovered] as number, unit)}`;

  return (
    <figure className="chart">
      <figcaption className="chart-title">
        <span>
          {title}
          {unit.symbol === '' ? '' : ` (${unit.symbol})`}
        </span>
        <span className="chart-hover">{hoveredText}</span>
      </figcaption>
      <div
        ref={container}
        className="chart-plot"
        role="img"
        aria-label={`${title}: ${description}`}
      />
    </figure>
  );
}
