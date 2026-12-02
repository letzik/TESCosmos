# Texture sources

Both maps are public-domain works of NASA / USGS, downscaled to 2048×1024 (equirectangular).

| File | Source | Credit | Licence |
|---|---|---|---|
| `masser_albedo.jpg` | [Mars Viking MDIM21 ClrMosaic 1km](https://commons.wikimedia.org/wiki/File:Mars_Viking_MDIM21_ClrMosaic_1km.jpg) | NASA / USGS (Viking MDIM 2.1 colour mosaic) | Public domain |
| `secunda_albedo.jpg` | [Enceladus Color Map](https://commons.wikimedia.org/wiki/File:Enceladus_Color_Map.jpg) | NASA / JPL-Caltech / Space Science Institute / LPI (Cassini) | Public domain |

Masser is based on Mars and Secunda (likely) on Enceladus in the games themselves (UESP *Lore:Masser*, *Lore:Secunda*); here they are re-tinted and given decay (holes into the Void) in the shaders.

## Tamriel coastline

`src/worlds/tamrielMask.ts` is a coarse 240×240 land/sea mask traced from the in-game world map of Tamriel in *The Elder Scrolls Online* (© ZeniMax Media; the image as hosted by UESP, *Lore:Tamriel*). Only the thresholded mask is kept, as fan-project reference data; the map image is not redistributed.
