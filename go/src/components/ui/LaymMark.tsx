import Svg, { Circle, Line } from 'react-native-svg';

/** The colours of a cut lime: the rind, the pale pith, the flesh (the app's lime accent). Fixed, so the mark looks the same in both themes. */
const RIND = '#5F8F00';
const PITH = '#F3FBD6';
const FLESH = '#C6F432';

/**
 * Laym's mark: a slice of lime seen from the front (rind, pith ring, eight segments meeting in the middle). Drawn, not a picture, so it
 * stays sharp at every size.
 */
export function LaymMark({ size = 20 }: { size?: number }) {
  const segments = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    return { x: 12 + Math.cos(a) * 8.1, y: 12 + Math.sin(a) * 8.1 };
  });
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Circle cx={12} cy={12} r={11.4} fill={RIND} />
      <Circle cx={12} cy={12} r={9.7} fill={PITH} />
      <Circle cx={12} cy={12} r={8.6} fill={FLESH} />
      {segments.map((p, i) => (
        <Line key={i} x1={12} y1={12} x2={p.x} y2={p.y} stroke={PITH} strokeWidth={1.15} strokeLinecap="round" />
      ))}
      <Circle cx={12} cy={12} r={1.3} fill={PITH} />
    </Svg>
  );
}
