// Line icons drawn for this piece (SF Symbols may only be used on Apple platforms, so these are our own).
// 24-unit grid, 1.6 stroke, round caps; colour comes from currentColor.
const SVG = 'http://www.w3.org/2000/svg';

/** closed outline with `teeth` flat-topped teeth between radius `inner` and `outer` */
function gearPath(teeth: number, outer: number, inner: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    // tooth: 40% of the step at the outer radius, flanks slightly narrower at the root
    for (const [r, da] of [[inner, -0.34], [outer, -0.2], [outer, 0.2], [inner, 0.34]] as const) {
      const t = a + da * step;
      pts.push(`${(12 + r * Math.cos(t)).toFixed(2)} ${(12 + r * Math.sin(t)).toFixed(2)}`);
    }
  }
  return `M${pts.join('L')}z`;
}

const PATHS = {
  // a speaker, with two waves when sound is on
  speaker: 'M4 9.5h3.2L12 5.5v13l-4.8-4H4z M15.5 9.2a4 4 0 0 1 0 5.6 M18 6.8a7.4 7.4 0 0 1 0 10.4',
  'speaker-off': 'M4 9.5h3.2L12 5.5v13l-4.8-4H4z M16 9.5l5 5 M21 9.5l-5 5',
  // a gear: a toothed outline around a hole (separate rays read as a sun)
  gear: gearPath(8, 9.2, 7.2) + ' M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  chevron: 'M14.5 5.5L8 12l6.5 6.5',
  close: 'M7 7l10 10 M17 7L7 17',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}
