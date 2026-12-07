// Reads the river's shape from an SVG drawing (assets/river.svg), as made in Inkscape or any vector
// editor: the path named "river", drawn from the source to the falls, and the circle or ellipse
// named "pool". A shape's name is its id or its Inkscape label (the name in the Objects panel).
// Plain string parsing with no browser APIs, so the same code runs in tests.

export interface Point {
  x: number;
  y: number;
}

export interface Ellipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface RiverDrawing {
  viewBox: { x: number; y: number; width: number; height: number };
  /** The river's centreline as a polyline, source first, in viewBox units. */
  points: Point[];
  /** Indices into `points` where one path command ends and the next starts: possible sharp corners. */
  joints: number[];
  pool: Ellipse;
}

export class RiverSvgError extends Error {
  constructor(message: string) {
    super(`assets/river.svg: ${message}`);
    this.name = 'RiverSvgError';
  }
}

/** Points per curve command when turning curves into straight pieces. */
const CURVE_SAMPLES = 16;

// ---- Transforms: [a, b, c, d, e, f] as in SVG's matrix(a b c d e f). ----

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that applies `inner` first, then `outer`. */
function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [A, B, C, D, E, F] = inner;
  return [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
}

function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

function numbers(text: string): number[] {
  return (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
}

export function parseTransform(text: string): Matrix {
  let m = IDENTITY;
  for (const [, name, args] of text.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const n = numbers(args ?? '');
    const rad = ((n[0] ?? 0) * Math.PI) / 180;
    let t: Matrix;
    switch (name) {
      case 'matrix':
        t = [n[0] ?? 1, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1, n[4] ?? 0, n[5] ?? 0];
        break;
      case 'translate':
        t = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
        break;
      case 'scale':
        t = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const r: Matrix = [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];
        const cx = n[1] ?? 0;
        const cy = n[2] ?? 0;
        t = compose(compose([1, 0, 0, 1, cx, cy], r), [1, 0, 0, 1, -cx, -cy]);
        break;
      }
      case 'skewX':
        t = [1, 0, Math.tan(rad), 1, 0, 0];
        break;
      default:
        t = [1, Math.tan(rad), 0, 1, 0, 0];
    }
    m = compose(m, t);
  }
  return m;
}

// ---- A minimal reader for the elements of an SVG file. ----

interface SvgElement {
  name: string;
  attrs: Record<string, string>;
  /** The element's own transform combined with all its ancestors'. */
  matrix: Matrix;
}

function readElements(text: string): SvgElement[] {
  const body = text.replace(/<!--[\s\S]*?-->/g, '');
  const out: SvgElement[] = [];
  const stack: Matrix[] = [IDENTITY];
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of body.matchAll(tag)) {
    const [, closing, rawName, rawAttrs, selfClosing] = m;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (rawAttrs ?? '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[a[1]!] = a[2] ?? a[3] ?? '';
    }
    const parent = stack[stack.length - 1]!;
    const matrix = attrs.transform ? compose(parent, parseTransform(attrs.transform)) : parent;
    const name = (rawName ?? '').split(':').pop()!;
    out.push({ name, attrs, matrix });
    if (!selfClosing) stack.push(matrix);
  }
  return out;
}

function isNamed(el: SvgElement, wanted: string): boolean {
  const names = [el.attrs.id, el.attrs['inkscape:label']].map((n) => n?.trim().toLowerCase());
  return names.includes(wanted);
}

// ---- Path data. ----

const ARITY: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Turns SVG path data into one polyline, sampling curves. Only one continuous line is allowed. */
export function flattenPath(d: string): { points: Point[]; joints: number[] } {
  const tokens = [...d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g)].map((m) =>
    m[1] !== undefined ? { cmd: m[1] } : { num: Number(m[2]) },
  );
  const points: Point[] = [];
  const joints: number[] = [];
  let cur: Point = { x: 0, y: 0 };
  let start: Point = cur;
  let lastCubic: Point | null = null;
  let lastQuad: Point | null = null;

  const lineTo = (p: Point) => {
    const prev = points[points.length - 1];
    if (!prev || prev.x !== p.x || prev.y !== p.y) points.push(p);
    cur = p;
  };
  const sample = (at: (t: number) => Point) => {
    for (let i = 1; i <= CURVE_SAMPLES; i++) lineTo(at(i / CURVE_SAMPLES));
  };

  let cmd: string | null = null;
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i]!;
    if ('cmd' in tok) {
      cmd = tok.cmd!;
      i++;
      if (cmd.toLowerCase() !== 'z') continue;
    } else if (cmd === null) {
      throw new RiverSvgError('the river path must start with a move (M)');
    } else if (cmd.toLowerCase() === 'z') {
      throw new RiverSvgError('the river path has a number after "Z"');
    }
    const c: string = cmd!;
    const lower = c.toLowerCase();
    const n = ARITY[lower]!;
    const args: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = tokens[i + k];
      if (!t || !('num' in t)) throw new RiverSvgError(`the river path has too few numbers after "${c}"`);
      args.push(t.num!);
    }
    i += n;
    const rel = c === lower;
    const pt = (x: number, y: number): Point => (rel ? { x: cur.x + x, y: cur.y + y } : { x, y });
    const from = cur;

    if (lower !== 'm' && points.length === 0) throw new RiverSvgError('the river path must start with a move (M)');
    switch (lower) {
      case 'm': {
        if (points.length > 0) throw new RiverSvgError('the river must be one continuous line (found a second M)');
        const p = pt(args[0]!, args[1]!);
        points.push(p);
        cur = start = p;
        cmd = rel ? 'l' : 'L'; // further pairs after a move are lines
        break;
      }
      case 'l':
        lineTo(pt(args[0]!, args[1]!));
        break;
      case 'h':
        lineTo({ x: rel ? cur.x + args[0]! : args[0]!, y: cur.y });
        break;
      case 'v':
        lineTo({ x: cur.x, y: rel ? cur.y + args[0]! : args[0]! });
        break;
      case 'c':
      case 's': {
        const c1: Point =
          lower === 'c'
            ? pt(args[0]!, args[1]!)
            : lastCubic
              ? { x: 2 * from.x - lastCubic.x, y: 2 * from.y - lastCubic.y }
              : from;
        const rest = lower === 'c' ? args.slice(2) : args;
        const c2 = pt(rest[0]!, rest[1]!);
        const p = pt(rest[2]!, rest[3]!);
        sample((t) => {
          const u = 1 - t;
          return {
            x: u * u * u * from.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p.x,
            y: u * u * u * from.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p.y,
          };
        });
        lastCubic = c2;
        break;
      }
      case 'q':
      case 't': {
        const q: Point =
          lower === 'q'
            ? pt(args[0]!, args[1]!)
            : lastQuad
              ? { x: 2 * from.x - lastQuad.x, y: 2 * from.y - lastQuad.y }
              : from;
        const p = lower === 'q' ? pt(args[2]!, args[3]!) : pt(args[0]!, args[1]!);
        sample((t) => {
          const u = 1 - t;
          return { x: u * u * from.x + 2 * u * t * q.x + t * t * p.x, y: u * u * from.y + 2 * u * t * q.y + t * t * p.y };
        });
        lastQuad = q;
        break;
      }
      case 'a':
        throw new RiverSvgError('arcs are not supported in the river path; in Inkscape use Path > Object to Path');
      case 'z':
        lineTo(start);
        break;
    }
    if (lower !== 'c' && lower !== 's') lastCubic = null;
    if (lower !== 'q' && lower !== 't') lastQuad = null;
    if (lower !== 'm') joints.push(points.length - 1);
  }
  if (points.length < 2) throw new RiverSvgError('the river path needs at least two points');
  return { points, joints: [...new Set(joints)].filter((j) => j > 0 && j < points.length - 1) };
}

// ---- The whole drawing. ----

export function parseRiverSvg(text: string): RiverDrawing {
  const elements = readElements(text);
  const svg = elements.find((e) => e.name === 'svg');
  if (!svg) throw new RiverSvgError('not an SVG file');

  const vb = svg.attrs.viewBox ? numbers(svg.attrs.viewBox) : [0, 0, ...numbers(`${svg.attrs.width ?? ''} ${svg.attrs.height ?? ''}`)];
  if (vb.length < 4 || !(vb[2]! > 0) || !(vb[3]! > 0)) throw new RiverSvgError('the drawing needs a viewBox (or a width and height)');
  const viewBox = { x: vb[0]!, y: vb[1]!, width: vb[2]!, height: vb[3]! };

  const paths = elements.filter((e) => e.name === 'path');
  const riverEl = paths.find((e) => isNamed(e, 'river')) ?? (paths.length === 1 ? paths[0] : undefined);
  if (!riverEl) throw new RiverSvgError('no path named "river" (set its id or its label in the Objects panel)');
  if (!riverEl.attrs.d) throw new RiverSvgError('the river path has no path data');
  const flat = flattenPath(riverEl.attrs.d);
  const points = flat.points.map((p) => apply(riverEl.matrix, p));

  const poolEl = elements.find((e) => (e.name === 'circle' || e.name === 'ellipse') && isNamed(e, 'pool'));
  if (!poolEl) throw new RiverSvgError('no circle or ellipse named "pool" (the overdue pool the river ends in)');
  const num = (key: string) => Number(poolEl.attrs[key] ?? 0);
  const rx = poolEl.name === 'circle' ? num('r') : num('rx');
  const ry = poolEl.name === 'circle' ? num('r') : num('ry');
  if (!(rx > 0) || !(ry > 0)) throw new RiverSvgError('the pool needs a size');
  const m = poolEl.matrix;
  const centre = apply(m, { x: num('cx'), y: num('cy') });
  const pool = { cx: centre.x, cy: centre.y, rx: rx * Math.hypot(m[0], m[1]), ry: ry * Math.hypot(m[2], m[3]) };

  return { viewBox, points, joints: flat.joints, pool };
}
