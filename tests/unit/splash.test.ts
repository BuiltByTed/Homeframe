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
  for (const [width, height] of [
    [466, 678], [678, 466], [669, 951], [951, 669], [469, 669],
    [382, 678], [678, 382], [867, 669], [669, 869], [951, 587],
  ] as const) {
    const fileName = `generated/splash-${width}x${height}@3x.png`;
    const link = startupLinks.find((entry) => entry.fileName === fileName);
    const media = link?.media.split(', ');
    expect(media).toHaveLength(4);
    for (const [deviceWidth, deviceHeight] of [[466, 678], [678, 466], [669, 951], [951, 669]] as const) {
      expect(media).toContain([
        `(device-width: ${deviceWidth}px)`, `(device-height: ${deviceHeight}px)`,
        `(width: ${width}px)`, `(height: ${height}px)`,
        '(-webkit-device-pixel-ratio: 3)', `(orientation: ${width < height ? 'portrait' : 'landscape'})`,
      ].join(' and '));
    }
    const image = assets.find((asset) => asset.fileName === fileName);
    expect(await sharp(image!.source).metadata()).toMatchObject({ width: width * 3, height: height * 3 });
  }
  // Fixed-display iPhones still use the physical screen under an opaque bar.
  expect(startupLinks).toContainEqual(expect.objectContaining({
    fileName: 'generated/splash-844x390@3x.png',
    media: '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  }));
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
