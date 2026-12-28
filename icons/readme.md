# RoamWise canonical golden-border identity — 17 December 2026

The locked artwork is the exact published ChatGPT RoamWise v1.1.1 icon:
`assets/img/roamwise-connector-icon-256.png` (256×256 RGB, SHA-256
`c69b2daf0a8147c98926b0359cf41bfd864aaae94a6e134a581230d1161b5433`).
This is also the URL submitted to Anthropic. **Never overwrite this file.**

`tools/brand/export_icons.py` derives the transparent logo without redrawing it.
Only the area outside its rounded gold border is masked. The original
256px raster is the source; larger images are lossless Lanczos-interpolated
exports, not new native-resolution artwork.

- Transparent PNGs: 16, 32, 48, 64, 72, 96, 128, 144, 152, 176, 180,
  192, 256, 384, 512, 768, 1024 and 1536px (the last is app-icon-source.png).
- Website: icon-512.png at root; favicon.ico (16/32/48/64/128/256);
  favicon-32.png; apple-touch-icon.png; compact 176px lossless WebP;
  maskable 512px (288px mark on navy); email/certificate PNGs.
- Google Play: play-store-icon-512.png, 32-bit RGBA, full square navy,
  inset gold-bordered mark, no added shadow, under 1024 KB.
- Android: android/icon-only.png and icon.png (1024px), separate 1024px
  adaptive foreground/background, splash.png and splash-dark.png (2732px).
  Adaptive and Play assets use padding to keep the gold outline visible.
  Android system status-bar notifications intentionally use a white silhouette.
- Social: assets/img/roamwise-share-20261217.jpg (1024px on navy).

The source image is immutable. Regenerate with Python + Pillow:
`python tools/brand/export_icons.py`. Re-run the Play creative pack and
Android build after updating the outputs. Play Console listing changes still
require upload/review; AAB delivery is a separate release step.
