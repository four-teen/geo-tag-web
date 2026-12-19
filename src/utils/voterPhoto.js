const JPEG_TYPE = "image/jpeg";
const PASSTHROUGH_TYPES = new Set([JPEG_TYPE, "image/png", "image/webp"]);
const MIN_PHOTO_EDGE = 240;

function resizePhoto(source, width, height, longestEdge) {
  const ratio = Math.min(1, longestEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("This browser could not prepare the photo.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function encodePhoto(canvas, targetBytes) {
  try {
    while (true) {
      for (const quality of [0.85, 0.74, 0.62]) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, JPEG_TYPE, quality));
        if (!blob || blob.type !== JPEG_TYPE) throw new Error("This browser could not save the photo as a JPEG.");
        if (blob.size <= targetBytes) return blob;
      }

      const longestEdge = Math.max(canvas.width, canvas.height);
      if (longestEdge <= MIN_PHOTO_EDGE) throw new Error("This photo could not be made small enough. Try taking a new photo.");
      const nextEdge = Math.max(MIN_PHOTO_EDGE, Math.floor(longestEdge * 0.8));
      const smaller = resizePhoto(canvas, canvas.width, canvas.height, nextEdge);
      canvas.width = 0;
      canvas = smaller;
    }
  } finally {
    canvas.width = 0;
  }
}

function jpegFile(blob, name) {
  return new File([blob], (name.replace(/\.[^.]+$/, "") || "photo") + ".jpg", { type: JPEG_TYPE });
}

export async function prepareVoterPhoto(source, { maxEdge, targetBytes, filename }) {
  if (source instanceof HTMLVideoElement) {
    if (!source.videoWidth || !source.videoHeight) throw new Error("Wait for the camera preview before taking a photo.");
    const snapshot = resizePhoto(source, source.videoWidth, source.videoHeight, maxEdge);
    return jpegFile(await encodePhoto(snapshot, targetBytes), filename);
  }

  const sourceUrl = URL.createObjectURL(source);
  let image;
  try {
    image = new Image();
    image.src = sourceUrl;
    try {
      await image.decode();
    } catch {
      throw new Error("This photo could not be opened. Try taking a new photo or choose a JPEG, PNG, or WebP file.");
    }

    const { naturalWidth, naturalHeight } = image;
    const canvas = resizePhoto(image, naturalWidth, naturalHeight, maxEdge);
    const resized = canvas.width !== naturalWidth || canvas.height !== naturalHeight;
    const blob = await encodePhoto(canvas, targetBytes);
    if (!resized && source.size <= blob.size && PASSTHROUGH_TYPES.has(source.type)) return source;
    return jpegFile(blob, source.name || filename);
  } finally {
    image?.removeAttribute("src");
    URL.revokeObjectURL(sourceUrl);
  }
}
