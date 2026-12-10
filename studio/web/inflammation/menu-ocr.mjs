// The worker and its English LSTM weights load from this Site only when needed.
const raster = /^image\/(?:jpeg|jpg|png|webp|avif|heic|heif|bmp|gif|x-ms-bmp)$/i;
const supportedExtension = /\.(?:jpe?g|png|webp|avif|hei[cf]|bmp|gif)$/i;
const abortError = () => new DOMException('Photo reading cancelled.', 'AbortError');

async function preparePhoto(file) {
  if (!(file instanceof Blob) || !file.size ||
      !(raster.test(file.type) || (!file.type && supportedExtension.test(file.name || '')))) {
    throw new Error('Choose a JPEG, PNG or another supported menu photo.');
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a menu photo smaller than 20 MB.');

  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); }
    catch { throw new Error('This photo could not be opened. Try a JPEG or PNG.'); }
    if (img.naturalWidth * img.naturalHeight > 64_000_000) {
      throw new Error('Crop the photo to the dishes you want to read.');
    }
    const longSide = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longSide < 1200 ? Math.min(2, 1200 / longSide) : Math.min(1, 2400 / longSide);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { alpha:false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const prepared = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!prepared) throw new Error('This photo could not be prepared. Try a different photo.');
    return await prepared.arrayBuffer();
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}

export async function readMenuPhoto(file, onProgress = () => {}, {signal} = {}) {
  if (signal?.aborted) throw abortError();
  onProgress('Opening your photo…');
  const bytes = await preparePhoto(file);
  if (signal?.aborted) throw abortError();
  onProgress('Preparing the menu reader…');
  if (signal?.aborted) throw abortError();
  const worker = new Worker(new URL('./ocr/menu-worker.js', import.meta.url));
  let timer, onAbort;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('This menu took too long to read. Try a closer crop or type the dish.')), 90_000);
      onAbort = () => reject(abortError());
      signal?.addEventListener('abort', onAbort, {once:true});
      worker.onerror = () => reject(new Error('The photo reader could not start. Try again or type the dish.'));
      worker.onmessage = ({data}) => {
        if (data.progress) { onProgress(data.progress); return; }
        if (data.error) { reject(new Error(data.error)); return; }
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (/[a-z]{3}/i.test(text)) resolve(text);
        else reject(new Error('The dish names were hard to read. Try a closer photo with the text upright, or type the dish.'));
      };
      worker.postMessage(bytes, [bytes]);
    });
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    worker.terminate();
  }
}
