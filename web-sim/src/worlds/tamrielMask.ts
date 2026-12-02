// Tamriel land/sea mask (Milestone 13 relayout), traced from the current in-game map of Tamriel
// (The Elder Scrolls Online world map, as shown on UESP Lore:Tamriel). The image itself is not
// stored: only this coarse 240x240 land mask, thresholded by colour, despeckled, with the teal
// High Rock / Wrothgar region (indistinguishable from the sea by colour) outlined by hand.
// Row-major from the map's north-west corner, x east, y south; one cell = 4 px of the 960 px map.
// Run-length encoded in base 36, starting with a sea run.

export const TAMRIEL_MASK_N = 240;

const RLE =
  "90a,6,6h,7,6c,c,53,3,16,e,4s,d,16,e,4j,l,16,f,4d,q,5,2,z,f,3i,1,2,5,j,u,4,4,5,4,9,3,d,f,3h,9,g,x" +
  ",4,e,7,4,e,e,3h,9,f,y,4,f,6,4,f,d,1h,1,1y,a,e,z,3,i,2,7,e,c,1h,5,1p,f,e,t,5,z,b,c,e,4,y,6,1n,i,c" +
  ",u,3,12,a,b,e,6,x,6,1n,h,c,v,3,13,a,a,5,4,4,8,x,4,1n,i,b,w,3,13,c,9,4,6,2,8,m,3,8,4,1n,i,a,x,3,1" +
  "3,c,4,b,3,5,6,l,5,3,9,1m,i,8,z,3,14,3,4,g,1,1,4,2,2,3,3,m,4,2,c,1k,j,7,10,3,1d,a,c,1,1,3,2,3,1,i" +
  ",4,2,d,1k,j,6,11,3,1h,5,g,6,5,2,2,g,e,1j,k,5,12,2,1i,4,j,3,6,2,6,c,d,1j,m,3,13,1,1e,1,5,1,u,2,8," +
  "a,d,1j,m,2,14,1,1,2,1b,2,3,1,u,1,1,2,b,6,5,5,3,1i,o,3,12,4,1b,3,10,1,d,6,1,8,1,1j,1t,4,1a,5,y,3," +
  "e,1w,1w,1,1c,4,y,3,f,1u,3a,4,y,4,f,1s,1y,1,1e,3,y,3,e,1t,15,1,s,1,1f,2,z,2,e,1s,15,1,s,1,1h,3,y," +
  "1,e,1s,14,1,2b,3,x,3,d,1r,14,1,2d,4,u,6,b,1o,f,4,n,1,2e,4,t,8,a,1l,h,5,m,2,2e,4,r,b,9,1k,h,6,l,2" +
  ",2g,4,r,a,a,1i,h,6,k,4,2g,5,q,a,a,1h,i,6,2,2,f,4,2i,4,q,b,a,1e,i,8,2,2,e,4,2j,5,q,a,b,1d,h,9,2,2" +
  ",b,6,2l,5,q,9,b,1e,g,e,6,2,2,2,2p,5,u,2,1,1,c,1e,h,o,2r,4,x,1,c,1e,d,r,2s,4,x,1,c,4,1,19,c,q,i,2" +
  ",2b,3,x,1,d,2,3,18,d,n,2x,3,w,2,d,1,4,18,d,c,1,6,32,2,v,3,d,2,3,18,c,c,3,4,33,2,x,2,c,2,4,16,c,d" +
  ",3b,1,x,1,d,1,6,15,b,e,3c,1,w,1,c,1,7,15,b,b,1,2,3d,1,v,1,c,1,8,13,b,b,3i,1,p,2,3,1,b,1,9,13,a,9" +
  ",3l,2,o,6,l,13,9,9,3n,2,d,4,6,5,l,15,8,8,3p,2,c,3,6,6,k,16,8,8,3q,2,c,2,6,3,l,18,7,8,3s,3,6,1,3," +
  "5,2,3,l,19,6,9,3t,2,4,1,1,1,3,6,1,3,j,1b,6,8,3v,2,3,g,j,1p,3v,2,3,6,5,6,h,1q,3v,3,2,5,7,4,i,1q,2" +
  "q,4,11,8,a,3,h,1r,2m,4,14,7,w,1r,3u,7,w,1r,3w,2,z,1r,2h,1,2f,1r,2g,4,2d,1r,2j,1,2c,1s,4w,1s,m,5," +
  "1s,1,2b,1t,c,4,6,a,4,1,1j,1,a,1,1z,1s,d,4,6,c,1v,3,1z,1u,a,5,7,d,1i,2,a,1,1z,1v,9,7,8,2,2,2,2,3," +
  "1i,4,2,1,5,1,1z,1w,8,8,g,2,1j,4,1,2,4,1,1y,1x,7,a,f,3,1k,1,3,2,3,1,1w,20,5,c,e,4,1s,1,1v,23,1,h," +
  "c,4,1t,1,1r,2o,b,4,1t,1,1r,2n,8,1,3,7,1q,2,1t,2k,8,b,1r,2,1t,2j,9,a,1r,2,1t,2h,c,9,1s,2,1t,2h,b," +
  "9,1t,1,1t,25,3,a,a,a,1s,2,1s,24,4,h,1,e,1q,5,1p,24,4,w,1q,6,1o,24,2,w,1s,7,1n,31,1t,6,1p,31,1t,5" +
  ",1,1,1p,2z,1t,7,1p,30,1s,8,1o,31,1r,8,1o,2t,3,5,1q,9,1o,2t,3,7,4,1,1j,9,1d,2,8,2u,3,c,9,1,1e,4,1" +
  "e,1,8,2v,1,c,9,2,1f,3,1d,3h,8,2,1i,2,1c,3j,3,5,2x,3q,1k,1,1d,2j,3,z,1o,1,1e,2i,6,w,34,29,4,5,8,r" +
  ",38,20,2,3,8,4,9,p,39,20,d,4,a,m,3b,20,d,5,a,k,3c,20,f,3,b,j,3c,20,h,2,1,3,6,i,3e,1z,m,2,5,i,3g," +
  "1r,s,3,5,g,3i,1p,t,3,5,g,1v,2,1l,1o,u,3,5,g,1v,3,1k,1o,v,2,4,h,1v,3,1j,1n,w,3,4,g,1w,2,1k,1o,t,4" +
  ",5,g,3h,1p,s,4,6,f,3i,1o,t,4,7,e,3i,2,1,1l,u,3,8,c,3j,1,4,1k,8,4,h,4,7,b,3k,1,4,1l,6,4,j,3,7,a,3" +
  "q,1m,4,4,l,2,8,9,22,1,1j,1,1,1t,p,1,8,a,21,1,1j,1v,p,2,7,a,21,1,1i,1w,q,2,6,9,21,2,1i,1v,s,2,5,9" +
  ",1x,7,1g,1v,t,2,5,9,1w,9,3,1,1a,1v,w,1,3,b,1u,f,19,1v,w,g,1s,h,19,1u,z,e,1p,f,2,3,18,1u,z,f,j,3," +
  "10,h,2,3,17,1v,z,h,g,5,z,g,3,3,17,1u,10,m,a,6,10,e,4,3,16,1t,11,r,5,8,z,d,4,4,15,1u,11,t,2,9,z,d" +
  ",3,5,12,1x,11,14,i,2,h,b,1,6,s,3,7,1y,z,16,i,3,h,h,s,3,8,1x,z,15,j,3,k,f,r,2,9,1x,z,15,i,5,k,d,r" +
  ",2,a,1z,9,2,2,3,g,16,f,9,j,d,s,2,8,1y,a,9,9,1,5,17,8,i,h,c,t,1,7,20,2,j,3,6,1,1a,4,m,4,1,c,a,11," +
  "4s,3,d,5,a,w,4x,3,e,3,c,v,4y,1,v,v,5t,f,5,b,5u,9,b,9,5x,5,h,4,8xk";

/** Decoded mask, 1 = land. */
export function decodeTamrielMask(): Uint8Array {
  const N = TAMRIEL_MASK_N;
  const m = new Uint8Array(N * N);
  let k = 0;
  let v = 0;
  for (const s of RLE.split(',')) {
    const r = parseInt(s, 36);
    m.fill(v, k, k + r);
    k += r;
    v ^= 1;
  }
  if (k !== N * N) throw new Error(`Tamriel mask: decoded ${k} cells`);
  return m;
}
