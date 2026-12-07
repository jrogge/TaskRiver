import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RiverSvgError, flattenPath, parseRiverSvg, parseTransform } from '../src/render/svgRiver';

const svg = (body: string, viewBox = '0 0 100 50') =>
  `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const POOL = '<ellipse id="pool" cx="90" cy="40" rx="8" ry="6"/>';

describe('flattenPath', () => {
  it('reads absolute and relative lines, H and V, and implicit repeats', () => {
    const { points, joints } = flattenPath('M 0,0 L 10 0 20,0 l 0,5 H 30 v 5 h -10 V 20');
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 5 },
      { x: 30, y: 5 },
      { x: 30, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 20 },
    ]);
    expect(joints).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('treats numbers after a move as lines, relative after m', () => {
    expect(flattenPath('m 5,5 10,0 0,10').points).toEqual([
      { x: 5, y: 5 },
      { x: 15, y: 5 },
      { x: 15, y: 15 },
    ]);
  });

  it('reads numbers packed together and exponents', () => {
    expect(flattenPath('M1e1-5L.5.5').points).toEqual([
      { x: 10, y: -5 },
      { x: 0.5, y: 0.5 },
    ]);
  });

  it('samples curves, ending exactly at their end points', () => {
    const { points } = flattenPath('M 0 0 C 0 10 10 10 10 0 S 20 -10 20 0 Q 25 10 30 0 T 40 0');
    const ends = [
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
      { x: 40, y: 0 },
    ];
    for (const e of ends) expect(points).toContainEqual(e);
    expect(points.length).toBeGreaterThan(40);
    // The first curve bulges down to y = 7.5 halfway.
    expect(Math.max(...points.slice(0, 17).map((p) => p.y))).toBeCloseTo(7.5, 1);
  });

  it('refuses arcs, a second line, and paths without a starting move', () => {
    expect(() => flattenPath('M 0 0 A 5 5 0 0 1 10 0')).toThrow(/Object to Path/);
    expect(() => flattenPath('M 0 0 L 5 5 M 10 10 L 20 20')).toThrow(/one continuous line/);
    expect(() => flattenPath('L 5 5')).toThrow(RiverSvgError);
    expect(() => flattenPath('M 0 0 Z 5')).toThrow(RiverSvgError);
    expect(() => flattenPath('M 0 0')).toThrow(/two points/);
  });
});

describe('parseTransform', () => {
  it('combines transforms left to right, as SVG does', () => {
    const [a, b, c, d, e, f] = parseTransform('translate(10, 20) scale(2)');
    expect([a, b, c, d, e, f]).toEqual([2, 0, 0, 2, 10, 20]);
  });

  it('rotates about a point', () => {
    const m = parseTransform('rotate(90 10 10)');
    // (20, 10) turns to (10, 20).
    expect(m[0] * 20 + m[2] * 10 + m[4]).toBeCloseTo(10);
    expect(m[1] * 20 + m[3] * 10 + m[5]).toBeCloseTo(20);
  });
});

describe('parseRiverSvg', () => {
  it('finds the river by its id and the pool ellipse', () => {
    const d = parseRiverSvg(svg(`<path id="river" d="M 0 10 H 90 V 40"/>${POOL}`));
    expect(d.viewBox).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(d.points).toEqual([
      { x: 0, y: 10 },
      { x: 90, y: 10 },
      { x: 90, y: 40 },
    ]);
    expect(d.joints).toEqual([1]);
    expect(d.pool).toEqual({ cx: 90, cy: 40, rx: 8, ry: 6 });
  });

  it('finds shapes by their Inkscape label, and accepts a circle for the pool', () => {
    const d = parseRiverSvg(
      svg(
        `<path id="path1" d="M 0 0 L 5 5"/>` +
          `<path id="path53" inkscape:label="River" d="M 0 10 H 90"/>` +
          `<circle id="path71" inkscape:label="pool" cx="90" cy="10" r="5"/>`,
      ),
    );
    expect(d.points[1]).toEqual({ x: 90, y: 10 });
    expect(d.pool).toEqual({ cx: 90, cy: 10, rx: 5, ry: 5 });
  });

  it('uses the only path when none is named river', () => {
    const d = parseRiverSvg(svg(`<path d="M 0 10 H 90"/>${POOL}`));
    expect(d.points).toHaveLength(2);
  });

  it('applies the transforms of groups and of the shapes themselves', () => {
    const d = parseRiverSvg(
      svg(
        `<g transform="translate(10,5)"><g transform="scale(2)">` +
          `<path id="river" d="M 0 0 H 10"/></g>` +
          `<ellipse id="pool" transform="translate(1,1)" cx="20" cy="0" rx="3" ry="2"/></g>`,
      ),
    );
    expect(d.points).toEqual([
      { x: 10, y: 5 },
      { x: 30, y: 5 },
    ]);
    expect(d.pool).toEqual({ cx: 31, cy: 6, rx: 3, ry: 2 });
  });

  it('ignores comments and uses width and height without a viewBox', () => {
    const d = parseRiverSvg(
      `<svg width="200" height="100"><!-- <path id="river" d="M 9 9 L 1 1"/> -->` +
        `<path id="river" d="M 0 0 H 50"/><circle id="pool" cx="50" cy="0" r="4"/></svg>`,
    );
    expect(d.viewBox).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(d.points[0]).toEqual({ x: 0, y: 0 });
  });

  it('explains what is missing', () => {
    expect(() => parseRiverSvg(svg(`<path id="river" d="M 0 0 H 50"/>`))).toThrow(/named "pool"/);
    expect(() => parseRiverSvg(svg(`<path d="M 0 0 H 5"/><path d="M 0 0 H 5"/>${POOL}`))).toThrow(
      /no path named "river"/,
    );
    expect(() => parseRiverSvg('<html></html>')).toThrow(/not an SVG/);
    expect(() => parseRiverSvg(svg(`<path id="river" d="M 0 0 H 50"/>`).replace(/ viewBox="[^"]*"/, ''))).toThrow(
      /viewBox/,
    );
  });

  it('reads the drawing that ships with the app', () => {
    const d = parseRiverSvg(readFileSync(new URL('../assets/river.svg', import.meta.url), 'utf8'));
    expect(d.points.length).toBeGreaterThan(2);
    expect(d.pool.rx).toBeGreaterThan(0);
  });
});
