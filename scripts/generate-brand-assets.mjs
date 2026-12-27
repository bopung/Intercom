import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const brandPath = path.join(root, "public/intercom.svg");
const brand = await readFile(brandPath);
const symbol = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <circle cx="18" cy="19" r="4" fill="#FFFFFF"/>
    <circle cx="46" cy="45" r="4" fill="#FFFFFF"/>
    <path d="M18 23v9c0 5 4 8 9 8h10c5 0 9 4 9 9" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    <path d="M46 41v-9c0-5-4-8-9-8H27c-5 0-9-4-9-9" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
  </svg>
`);
const round = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="30" fill="#0066CC"/>
    <circle cx="18" cy="19" r="4" fill="#FFFFFF"/>
    <circle cx="46" cy="45" r="4" fill="#FFFFFF"/>
    <path d="M18 23v9c0 5 4 8 9 8h10c5 0 9 4 9 9" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    <path d="M46 41v-9c0-5-4-8-9-8H27c-5 0-9-4-9-9" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
  </svg>
`);

async function replaceImage(file, source, width, height) {
  const output = await sharp(source, { density: 300 }).resize(width, height, { fit: "contain" }).png().toBuffer();
  const temporary = `${file}.next`;
  await writeFile(temporary, output);
  await rename(temporary, file);
}

for (const size of [192, 512]) {
  await replaceImage(path.join(root, `public/icon-${size}.png`), brand, size, size);
}

const resPath = path.join(root, "android/app/src/main/res");
const directories = (await readdir(resPath, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

for (const directory of directories) {
  if (directory.startsWith("mipmap-") && directory !== "mipmap-anydpi-v26") {
    for (const name of ["ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"]) {
      const file = path.join(resPath, directory, name);
      const width = (await sharp(file).metadata()).width ?? 48;
      const source = name === "ic_launcher_foreground.png" ? symbol : name === "ic_launcher_round.png" ? round : brand;
      await replaceImage(file, source, width, width);
    }
  }
  if (directory.startsWith("drawable")) {
    const file = path.join(resPath, directory, "splash.png");
    if (!(await readdir(path.dirname(file))).includes("splash.png")) continue;
    const metadata = await sharp(file).metadata();
    const width = metadata.width ?? 480;
    const height = metadata.height ?? 320;
    const logoSize = Math.round(Math.min(width, height) * 0.24);
    const logo = await sharp(brand, { density: 300 }).resize(logoSize, logoSize).png().toBuffer();
    const output = await sharp({
      create: { width, height, channels: 4, background: "#f5f5f7" },
    })
      .composite([{ input: logo, left: Math.round((width - logoSize) / 2), top: Math.round((height - logoSize) / 2) }])
      .png()
      .toBuffer();
    const temporary = `${file}.next`;
    await writeFile(temporary, output);
    await rename(temporary, file);
  }
}

console.log("Brand icons and Android splash assets generated.");
