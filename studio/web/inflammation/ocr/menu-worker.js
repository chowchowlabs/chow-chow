// Single-use worker. The main thread terminates it after each image or cancellation.
importScripts('./tesseract-core-6.0.0-lstm.js');

async function englishWeights() {
  const response = await fetch('./eng-best-int-1.0.0.b64', {cache:'force-cache'});
  if (!response.ok) throw new Error('The English reader could not load. Try again or type the dish.');
  const binary = atob(await response.text());
  const compressed = Uint8Array.from(binary, c => c.charCodeAt(0));
  const decoded = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(decoded).arrayBuffer());
}

self.onmessage = async ({ data }) => {
  try {
    const [core, language] = await Promise.all([TesseractCore(), englishWeights()]);
    core.FS.writeFile('/eng.traineddata', language);
    const api = new core.TessBaseAPI();
    if (api.Init(null, 'eng', 1) !== 0) throw new Error('The English reader could not start. Try again or type the dish.');
    self.postMessage({progress:'Reading dish names…'});
    core.FS.writeFile('/input', new Uint8Array(data));
    if (api.SetImageFile(1, 0) !== 0) throw new Error('The photo could not be read. Try a JPEG or PNG.');
    api.SetPageSegMode(3); // Automatic layout: menus can have multiple columns and sections.
    api.SetVariable('user_defined_dpi', '300');
    api.SetVariable('preserve_interword_spaces', '1');
    api.Recognize(null);
    const text = api.GetUTF8Text();
    api.End();
    self.postMessage({text});
  } catch (error) {
    self.postMessage({error:error instanceof Error && /^(The English reader|The photo could)/.test(error.message)
      ? error.message : 'The photo reader could not finish. Try a closer photo or type the dish.'});
  }
};
