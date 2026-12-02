import { describe, expect, it } from 'vitest';
import { BODIES, bodyByName } from './mundus';
import { PRINCES, SPOKES, oblivionSectors, offWheel, wheelAngle } from './wheel';

describe('the Wheel', () => {
  it('has eight spokes: the eight Aedra, each with one of the eight Towers', () => {
    expect(SPOKES).toHaveLength(8);
    expect(new Set(SPOKES.map((s) => s.plane)).size).toBe(8);
    expect(new Set(SPOKES.map((s) => s.tower)).size).toBe(8);
    expect(SPOKES.filter((s) => s.broken).map((s) => s.tower)).toEqual(['Walk-Brass']);
  });

  it('lays every Aedric plane in the wheel plane (edge-on it is a Tower); Baan Dar the rogue is off it', () => {
    for (const s of SPOKES) expect(offWheel(bodyByName(s.plane).position) / 1e5).toBeLessThan(1e-9);
    expect(offWheel(bodyByName('Baan Dar').position)).toBeGreaterThan(1000);
  });

  it('spaces the five primary spokes 60° apart and leaves the sixth slot empty', () => {
    const deg = (n: string) => (((wheelAngle(bodyByName(n).position) * 180) / Math.PI) + 360) % 360;
    const prim = ['Julianos', 'Kynareth', 'Akatosh', 'Zenithar', 'Arkay'].map(deg);
    const circ = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    prim.forEach((a, i) => expect(circ(a, i * 60)).toBeLessThan(1e-6));
    const all = BODIES.filter((b) => SPOKES.some((s) => s.plane === b.name)).map((b) => deg(b.name));
    expect(all.some((a) => a > 270 && a < 330)).toBe(false);
  });

  it('puts the sixteen Princes in the spaces between the spokes, two each', () => {
    const sec = oblivionSectors();
    expect(sec).toHaveLength(16);
    expect(new Set(sec.map((s) => s.prince))).toEqual(new Set(PRINCES));
  });
});
