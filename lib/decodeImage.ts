/** Resolves once the browser has decoded `src` as an image, and rejects if
 * it can't (a corrupt file, or a format it doesn't read, such as HEIC in
 * most browsers) — so the photo step can say so before opening the crop
 * window, rather than opening an empty one. */
export function decodeImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve({ width: img.naturalWidth, height: img.naturalHeight });
      else reject(new Error("empty image"));
    };
    img.onerror = () => reject(new Error("undecodable image"));
    img.src = src;
  });
}
