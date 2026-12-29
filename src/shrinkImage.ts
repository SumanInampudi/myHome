const MAX_SIDE = 1600;
const QUALITY = 0.82;
const SKIP_BELOW = 400 * 1024;
const SHRINKABLE = /^image\/(jpeg|png|webp|heic|heif)$/i;

// Phone photos are 2-8 MB; a 1600px JPEG keeps receipts readable at a tenth of the size.
// Anything that cannot be decoded, or would not get smaller, is sent untouched.
export async function shrinkImage(file: File): Promise<File> {
  const heic = /heic|heif/i.test(file.type);
  if (!SHRINKABLE.test(file.type) || (file.size <= SKIP_BELOW && !heic)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || (!heic && blob.size >= file.size)) return file;
    const base = file.name.replace(/\.[a-z0-9]+$/i, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
