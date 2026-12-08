import { useMemo } from 'react';
import { code128 } from '../lib/code128';

/**
 * Real Code 128 barcode (same bars as the printed labels / contract), drawn as SVG.
 * `quiet` adds the white margin scanners need (10 modules on each side).
 */
export default function Barcode({
  value,
  className,
  height = 40,
  quiet = true,
  color = '#000',
}: {
  value: string;
  className?: string;
  /** Bar height in viewBox units (a module = 1 unit). */
  height?: number;
  quiet?: boolean;
  color?: string;
}) {
  const bc = useMemo(() => code128(value), [value]);
  const q = quiet ? 10 : 0;
  return (
    <svg
      viewBox={`${-q} 0 ${bc.width + 2 * q} ${height}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className={className}
      role="img"
      aria-label={`Code-barres ${bc.text}`}
    >
      {bc.bars.map(([x, w]) => (
        <rect key={x} x={x} y={0} width={w} height={height} fill={color} />
      ))}
    </svg>
  );
}
