import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { generateAssets } from '../../packages/vite/src/assets.js';
import { bootSplashMarkup } from '../../packages/vite/src/splash.js';

it('generates matching iPhone Duo startup images for both displays and orientations', { timeout: 30_000 }, async () => {
  const { assets, startupLinks } = await generateAssets({
    app: {
      id: '/', name: 'Homeframe', shortName: 'Homeframe', startUrl: '/', scope: '/',
      themeColor: '#112233', backgroundColor: '#112233', icon: './examples/kitchen-sink/brand/icon.svg',
    },
  }, process.cwd(), '/');
  for (const [width, height, pixelsWide, pixelsHigh] of [
    [466, 678, 1398, 2034],
    [669, 951, 2007, 2853],
  ] as const) {
    for (const orientation of ['portrait', 'landscape']) {
      const media = `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: 3) and (orientation: ${orientation})`;
      const link = startupLinks.find((entry) => entry.media === media);
      expect(link).toBeDefined();
      const image = assets.find((asset) => asset.fileName === link!.fileName);
      expect(image).toBeDefined();
      expect(await sharp(image!.source).metadata()).toMatchObject({
        width: orientation === 'portrait' ? pixelsWide : pixelsHigh,
        height: orientation === 'portrait' ? pixelsHigh : pixelsWide,
      });
    }
  }
});

describe('boot splash markup', () => {
  it('omits the title element when splash.title is empty', () => {
    const markup = bootSplashMarkup({
      inlineLogo: 'data:image/png;base64,logo',
      title: '',
      appName: 'Fallback app name',
    });

    expect(markup).toContain('<img');
    expect(markup).not.toContain('<span');
    expect(markup).not.toContain('Fallback app name');
  });

  it('falls back to the app name only when splash.title is absent', () => {
    const markup = bootSplashMarkup({
      inlineLogo: 'data:image/png;base64,logo',
      title: undefined,
      appName: 'Home & Work',
    });

    expect(markup).toContain('<span>Home &amp; Work</span>');
  });
});
