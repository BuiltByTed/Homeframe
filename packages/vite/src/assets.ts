import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import sharp from 'sharp';
import { duoDisplays } from './splash.js';
import type { GeneratedHomeframeAsset, HomeframeConfig } from './types.js';

interface AppleDevice {
  cssWidth: number;
  cssHeight: number;
  ratio: number;
}

const appleDevices: AppleDevice[] = [
  { cssWidth: 320, cssHeight: 568, ratio: 2 },
  { cssWidth: 375, cssHeight: 667, ratio: 2 },
  { cssWidth: 414, cssHeight: 736, ratio: 3 },
  { cssWidth: 375, cssHeight: 812, ratio: 3 },
  { cssWidth: 414, cssHeight: 896, ratio: 2 },
  { cssWidth: 414, cssHeight: 896, ratio: 3 },
  { cssWidth: 390, cssHeight: 844, ratio: 3 },
  { cssWidth: 428, cssHeight: 926, ratio: 3 },
  { cssWidth: 393, cssHeight: 852, ratio: 3 },
  { cssWidth: 430, cssHeight: 932, ratio: 3 },
  { cssWidth: 402, cssHeight: 874, ratio: 3 },
  { cssWidth: 420, cssHeight: 912, ratio: 3 },
  { cssWidth: 440, cssHeight: 956, ratio: 3 },
  { cssWidth: 744, cssHeight: 1133, ratio: 2 },
  { cssWidth: 768, cssHeight: 1024, ratio: 2 },
  { cssWidth: 810, cssHeight: 1080, ratio: 2 },
  { cssWidth: 820, cssHeight: 1180, ratio: 2 },
  { cssWidth: 834, cssHeight: 1112, ratio: 2 },
  { cssWidth: 834, cssHeight: 1194, ratio: 2 },
  { cssWidth: 834, cssHeight: 1210, ratio: 2 },
  { cssWidth: 1024, cssHeight: 1366, ratio: 2 },
  { cssWidth: 1032, cssHeight: 1376, ratio: 2 },
];

// The Duo reports one physical display even when launching into another
// window. Require an exact viewport match so an unknown window never gets
// a differently proportioned bitmap. Both Split View panes have the same size.
const duoScreens = duoDisplays.flatMap(([w, h]) => [[w, h], [h, w]] as const);
const duoWindows = [
  ...duoScreens,
  [469, 669],
  // A system edge can be reserved outside the installed web view.
  [382, 678], [678, 382], [867, 669], [669, 869], [951, 587],
] as const;

const appleCanvases = [
  ...appleDevices.flatMap(({ cssWidth, cssHeight, ratio }) => {
    // Fixed displays use portrait device dimensions in both orientations.
    const media = [`(device-width: ${cssWidth}px) and (device-height: ${cssHeight}px)`];
    return [
      { width: cssWidth, height: cssHeight, ratio, media },
      { width: cssHeight, height: cssWidth, ratio, media },
    ];
  }),
  ...duoWindows.map(([width, height]) => ({
    width, height, ratio: 3,
    media: duoScreens.map(([w, h]) =>
      `(device-width: ${w}px) and (device-height: ${h}px) and (width: ${width}px) and (height: ${height}px)`),
  })),
];

export interface GeneratedAssetSet {
  assets: GeneratedHomeframeAsset[];
  startupLinks: Array<{ fileName: string; href: string; media: string }>;
  inlineLogo: string;
}

function sourcePath(root: string, value: string): string {
  return isAbsolute(value) ? value : resolve(root, value);
}

async function iconBuffer(
  source: Buffer,
  size: number,
  paddingRatio = 0,
  background: string | { r: number; g: number; b: number; alpha: number } = { r: 0, g: 0, b: 0, alpha: 0 },
): Promise<Buffer> {
  const contentSize = Math.round(size * (1 - 2 * paddingRatio));
  const content = await sharp(source).resize(contentSize, contentSize, {
    fit: 'contain',
    withoutEnlargement: false,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  }).png().toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background },
  }).composite([{ input: content, gravity: 'center' }]).png({ compressionLevel: 9 }).toBuffer();
}

async function startupImage(
  source: Buffer,
  width: number,
  height: number,
  background: string,
): Promise<Buffer> {
  const logoSize = Math.max(96, Math.round(Math.min(width, height) * 0.22));
  const logo = await iconBuffer(source, logoSize);
  return sharp({ create: { width, height, channels: 4, background } })
    .composite([{ input: logo, gravity: 'center' }])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

export async function generateAssets(
  config: HomeframeConfig,
  root: string,
  base: string,
): Promise<GeneratedAssetSet> {
  const icon = await readFile(sourcePath(root, config.app.icon));
  const maskable = config.app.maskableIcon
    ? await readFile(sourcePath(root, config.app.maskableIcon))
    : null;
  const appleTouchIcon = config.app.appleTouchIcon
    ? await readFile(sourcePath(root, config.app.appleTouchIcon))
    : icon;
  const splashLogo = config.splash?.logo
    ? await readFile(sourcePath(root, config.splash.logo))
    : icon;
  const maskablePadding = config.app.maskableIconPaddingRatio ?? 0.2172;
  // Android/Chrome apply a device-specific mask to this entire canvas. Using
  // the launch-screen background here creates the familiar white/off-white
  // plate around otherwise transparent brand artwork. Adaptive icons need an
  // intentional, opaque brand canvas instead.
  const maskableBackground = config.app.maskableIconBackgroundColor ?? config.app.themeColor;
  const assets: GeneratedHomeframeAsset[] = [];

  const addIcon = async (
    fileName: string,
    source: Buffer,
    size: number,
    purpose: string,
    paddingRatio = 0,
    background?: string,
  ) => {
    assets.push({
      fileName,
      source: await iconBuffer(source, size, paddingRatio, background),
      mimeType: 'image/png',
      purpose,
      width: size,
      height: size,
    });
  };

  await Promise.all([
    addIcon('generated/icon-192.png', icon, 192, 'manifest any'),
    addIcon('generated/icon-512.png', icon, 512, 'manifest any'),
    // The default centered square is 56.56% of the canvas, fitting wholly in
    // the standardized 40%-radius maskable safe circle. Apps whose source is
    // already an adaptive/full-bleed composition can explicitly reduce the
    // inset so the operating system does not display a redundant outer frame.
    ...(maskable ? [
      addIcon('generated/icon-maskable-192.png', maskable, 192, `manifest maskable; ${Math.round(maskablePadding * 100)}% edge inset`, maskablePadding, maskableBackground),
      addIcon('generated/icon-maskable-512.png', maskable, 512, `manifest maskable; ${Math.round(maskablePadding * 100)}% edge inset`, maskablePadding, maskableBackground),
    ] : []),
    addIcon('generated/apple-touch-icon.png', appleTouchIcon, 180, 'Apple touch icon'),
    addIcon('generated/favicon-32.png', icon, 32, 'favicon'),
    addIcon('generated/notification-icon.png', icon, 192, 'notification icon'),
    addIcon('generated/notification-badge.png', maskable ?? icon, 96, 'notification badge', 0.15),
  ]);

  const inlineLogoBuffer = await iconBuffer(splashLogo, 512);
  const inlineLogo = `data:image/png;base64,${inlineLogoBuffer.toString('base64')}`;
  const startupLinks: GeneratedAssetSet['startupLinks'] = [];

  if (config.splash?.enabled !== false && config.splash?.generateAppleStartupImages !== false) {
    const scheme = config.app.colorScheme ?? 'system';
    const lightBackground = config.app.backgroundColor;
    const darkBackground = config.app.backgroundColorDark ?? lightBackground;
    const variants = scheme === 'system' && darkBackground !== lightBackground
      ? [
          { suffix: '', background: lightBackground, media: '(prefers-color-scheme: light)' },
          { suffix: '-dark', background: darkBackground, media: '(prefers-color-scheme: dark)' },
        ]
      : [{
          suffix: '',
          background: scheme === 'dark' ? darkBackground : lightBackground,
          media: '',
        }];
    for (const { width, height, ratio, media } of appleCanvases) {
      const orientation = width < height ? 'portrait' : 'landscape';
      const pixelWidth = width * ratio;
      const pixelHeight = height * ratio;
      for (const variant of variants) {
        const fileName = `generated/splash-${width}x${height}@${ratio}x${variant.suffix}.png`;
        assets.push({
          fileName,
          source: await startupImage(splashLogo, pixelWidth, pixelHeight, variant.background),
          mimeType: 'image/png',
          purpose: `Apple startup ${orientation}${variant.media ? ` ${variant.media}` : ''}`,
          width: pixelWidth,
          height: pixelHeight,
        });
        startupLinks.push({
          fileName,
          href: joinBase(base, fileName),
          media: media.map((dimensions) => [
            dimensions,
            `(-webkit-device-pixel-ratio: ${ratio})`,
            `(orientation: ${orientation})`,
            variant.media,
          ].filter(Boolean).join(' and ')).join(', '),
        });
      }
    }
  }

  return { assets, startupLinks, inlineLogo };
}

export function joinBase(base: string, path: string): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${path.replace(/^\//, '')}`;
}
