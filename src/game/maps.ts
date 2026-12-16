import * as THREE from "three";
import skyUrl from "../assets/sky.jpg";

const files = import.meta.glob<string>("../assets/maps/*.{jpg,png}", {
  eager: true,
  import: "default",
  query: "?url",
});
const images = new Map<string, HTMLImageElement>();
let preparing: Promise<void> | undefined;

async function image(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export function preloadMaps() {
  return (preparing ??= Promise.all(Object.entries(files).map(async ([path, url]) => {
    const name = path.split("/").pop()!.split(".")[0];
    images.set(name, await image(url));
  })).then(() => undefined));
}

export function canvasMap(name: string, width?: number) {
  const src = images.get(name)!;
  const c = document.createElement("canvas");
  c.width = width ?? src.width;
  c.height = Math.round(c.width * src.height / src.width);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// The original radiance panorama is log-encoded so it can travel with the
// other images in a single offline HTML. Decode into linear half-floats once.
export async function skyTexture(width: number) {
  const src = await image(skyUrl);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(src, 0, 0, width, width / 2);
  const rgba = ctx.getImageData(0, 0, width, width / 2).data;
  const lut = Uint16Array.from({ length: 256 }, (_, k) => {
    const radiance = (2 ** (10 * k / 255) - 1) / 16;
    return THREE.DataUtils.toHalfFloat(radiance / (1 + 0.085 * radiance));
  });
  const pixels = new Uint16Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    pixels[i] = lut[rgba[i]];
    pixels[i + 1] = lut[rgba[i + 1]];
    pixels[i + 2] = lut[rgba[i + 2]];
    pixels[i + 3] = 0x3c00;
  }
  const sky = new THREE.DataTexture(pixels, width, width / 2, THREE.RGBAFormat, THREE.HalfFloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.LinearSRGBColorSpace;
  sky.minFilter = sky.magFilter = THREE.LinearFilter;
  sky.flipY = true;
  sky.needsUpdate = true;
  return sky;
}