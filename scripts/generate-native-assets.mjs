import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const logoSvg = path.join(root, 'assets', 'logo.svg');
const splashSvg = path.join(root, 'assets', 'splash.svg');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function generate() {
  const logoBuf = fs.readFileSync(logoSvg);
  const splashBuf = fs.readFileSync(splashSvg);

  // 1. Web & MediaSession icons
  const publicDir = path.join(root, 'public');
  ensureDir(publicDir);
  await sharp(logoBuf).resize(192, 192).png().toFile(path.join(publicDir, 'icon-192.png'));
  await sharp(logoBuf).resize(512, 512).png().toFile(path.join(publicDir, 'icon-512.png'));

  // 2. Android mipmap launcher icons
  const androidDensities = [
    { dir: 'mipmap-mdpi', size: 48, fg: 108 },
    { dir: 'mipmap-hdpi', size: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', size: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', size: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', size: 192, fg: 432 },
  ];

  const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
  for (const d of androidDensities) {
    const targetDir = path.join(androidRes, d.dir);
    if (!fs.existsSync(targetDir)) continue;
    await sharp(logoBuf).resize(d.size, d.size).png().toFile(path.join(targetDir, 'ic_launcher.png'));
    await sharp(logoBuf).resize(d.size, d.size).png().toFile(path.join(targetDir, 'ic_launcher_round.png'));
    await sharp(logoBuf).resize(d.fg, d.fg).png().toFile(path.join(targetDir, 'ic_launcher_foreground.png'));
  }

  // Android splash drawables
  const androidSplashDirs = [
    'drawable',
    'drawable-port-mdpi',
    'drawable-port-hdpi',
    'drawable-port-xhdpi',
    'drawable-port-xxhdpi',
    'drawable-port-xxxhdpi',
    'drawable-land-mdpi',
    'drawable-land-hdpi',
    'drawable-land-xhdpi',
    'drawable-land-xxhdpi',
    'drawable-land-xxxhdpi',
  ];
  for (const dirName of androidSplashDirs) {
    const target = path.join(androidRes, dirName, 'splash.png');
    if (fs.existsSync(target)) {
      await sharp(splashBuf).resize(1080, 1080).png().toFile(target);
    }
  }

  // 3. iOS AppIcon & Splash
  const iosIcon = path.join(
    root,
    'ios',
    'App',
    'App',
    'Assets.xcassets',
    'AppIcon.appiconset',
    'AppIcon-512@2x.png'
  );
  if (fs.existsSync(path.dirname(iosIcon))) {
    await sharp(logoBuf).resize(1024, 1024).png().toFile(iosIcon);
  }

  const iosSplashDir = path.join(root, 'ios', 'App', 'App', 'Assets.xcassets', 'Splash.imageset');
  if (fs.existsSync(iosSplashDir)) {
    for (const fname of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      const fpath = path.join(iosSplashDir, fname);
      if (fs.existsSync(fpath)) {
        await sharp(splashBuf).resize(1600, 1600).png().toFile(fpath);
      }
    }
  }

  console.log('✓ Native Android, iOS & Web icons and splash screens generated!');
}

generate().catch((err) => {
  console.error(err);
  process.exit(1);
});
