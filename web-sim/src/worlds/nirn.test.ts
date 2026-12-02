import { describe, expect, it } from 'vitest';
import { distance } from '../math/vec';
import { NIRN, TOWERS, dirToLonLat, lonLatToDir, nirnSample, towerAlignment } from './nirn';

describe('Nirn, the finite ball', () => {
  it('has the eight Towers on land at their lore sites, Orichalc drowned with Yokuda', () => {
    expect(TOWERS).toHaveLength(8);
    for (const t of TOWERS) {
      const h = nirnSample(t.lon, t.lat).height;
      if (t.sunken) expect(h).toBeLessThan(0);
      else expect(h).toBeGreaterThan(3);
    }
  });

  it('places Tamriel at the centre of the map with seas around, and the other continents', () => {
    expect(nirnSample(0, 5).height).toBeGreaterThan(0); // the Heartland
    expect(nirnSample(0, 63).height).toBeGreaterThan(0); // Atmora
    expect(nirnSample(70, 10).height).toBeGreaterThan(0); // Akavir
    expect(nirnSample(-40, 0).height).toBeLessThan(0); // the Abecean Sea, towards Yokuda
    expect(nirnSample(160, -30).height).toBeLessThan(0); // open ocean
  });

  it('round-trips longitude/latitude and turns with its own day', () => {
    const [lon, lat] = dirToLonLat(lonLatToDir(-21.5, 13.5));
    expect(lon).toBeCloseTo(-21.5, 9);
    expect(lat).toBeCloseTo(13.5, 9);
    expect(distance(NIRN.def.centreM, [0, 0, 0])).toBe(0);
    const a = TOWERS.map((t) => towerAlignment(t, 3));
    const b = TOWERS.map((t) => towerAlignment(t, 9));
    expect(a.some((x, i) => Math.abs(x - b[i]) > 0.1)).toBe(true);
  });
});
