import { useMemo } from 'react';
import QRCode from 'qrcode';

/** QR code drawn as one SVG path (sharp on screen and on paper). */
export default function QrCode({ value, className, title }: { value: string; className?: string; title?: string }) {
  const { d, n } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    let path = '';
    for (let r = 0; r < size; r++) {
      let c = 0;
      while (c < size) {
        if (!qr.modules.get(r, c)) {
          c++;
          continue;
        }
        const start = c;
        while (c < size && qr.modules.get(r, c)) c++;
        path += `M${start} ${r}h${c - start}v1h${start - c}z`;
      }
    }
    return { d: path, n: size };
  }, [value]);
  // 2-module white quiet zone around it so phones read it easily.
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" className={className} role="img" aria-label={title ?? 'QR code'}>
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
