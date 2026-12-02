import { describe, expect, it } from 'vitest';
import { distance } from '../math/vec';
import { NIRN, TOWERS, dirToLonLat, dirToMapCell, lonLatToDir, mapCellToDir, mapCellToLonLat, nirnSample, towerAlignment } from './nirn';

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
    expect(nirnSample(0, 12).height).toBeGreaterThan(0); // the Heartland
    expect(nirnSample(0, 63).height).toBeGreaterThan(0); // Atmora
    expect(nirnSample(70, 10).height).toBeGreaterThan(0); // Akavir
    expect(nirnSample(-45, 5).height).toBeLessThan(0); // the Abecean Sea, towards Yokuda
    expect(nirnSample(160, -30).height).toBeLessThan(0); // open ocean
  });

  it('follows the traced map of Tamriel: provinces on land, its bays and seas under water', () => {
    const at = (x: number, y: number) => nirnSample(...mapCellToLonLat(x, y)).height;
    // Land: Skyrim, Cyrodiil, Vvardenfell, Summerset, Valenwood, Elsweyr, Black Marsh, Solstheim.
    for (const [x, y] of [[115, 70], [120, 120], [176, 90], [36, 168], [92, 165], [125, 165], [180, 150], [153, 55]]) {
      expect(at(x, y)).toBeGreaterThan(0);
    }
    // Sea: the Iliac Bay, Topal Bay, the strait between Summerset and Valenwood, the Sea of Ghosts.
    for (const [x, y] of [[36, 90], [142, 180], [64, 160], [120, 40]]) expect(at(x, y)).toBeLessThan(0);
    const [x, y] = dirToMapCell(mapCellToDir(40.5, 170.25));
    expect(x).toBeCloseTo(40.5, 9);
    expect(y).toBeCloseTo(170.25, 9);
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
