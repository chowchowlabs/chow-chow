/*
 * Local 4-bit adaptation of minishlab/potion-base-2M by Stephan Tulkens and
 * Thomas van Dongen. https://huggingface.co/minishlab/potion-base-2M
 *
 * MIT License
 * Copyright (c) 2024 Thomas van Dongen
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import {packedRows, rowScales, vocabulary} from './embeddings-data.mjs';

const width = 64;
let model;

function decodeBase64(encoded) {
  return Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
}

function loadModel() {
  if (model) return model;
  const ids = new Map(vocabulary.split('\n').map((token, index) => [token, index]));
  const scaleBytes = decodeBase64(rowScales);
  const view = new DataView(scaleBytes.buffer);
  const scales = Float32Array.from({length: ids.size}, (_, i) => view.getFloat32(i * 4, true));
  model = {ids, scales, rows: decodeBase64(packedRows)};
  return model;
}

function tokenIds(word, ids) {
  const full = ids.get(word);
  if (full !== undefined) return [full];
  const chars = Array.from(word);
  if (chars.length > 100) return [];
  const pieces = [];
  let start = 0;
  while (start < chars.length) {
    let end = chars.length;
    let id;
    while (end > start) {
      const piece = (start ? '##' : '') + chars.slice(start, end).join('');
      id = ids.get(piece);
      if (id !== undefined) break;
      end--;
    }
    if (id === undefined) return []; // The upstream encoder drops [UNK].
    pieces.push(id);
    start = end;
  }
  return pieces;
}

/** Compute a normalized Model2Vec sentence vector; an empty token set gives zeros. */
export function embed(text) {
  const vector = new Float32Array(width);
  if (!text?.trim()) return vector;
  const {ids, rows, scales} = loadModel();
  // Lowercased BERT normalization and punctuation pre-tokenization. Chinese
  // ideographs are standalone words in the pinned tokenizer.
  const normalized = text.replace(/[\t\r\n]/g, ' ').replace(/[\p{Cc}\p{Cf}\uFFFD]/gu, '')
    .toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '').replace(/(\p{Script=Han})/gu, ' $1 ');
  const words = normalized.match(/[!-/:-@\[-`{-~\p{P}]|[^\s!-/:-@\[-`{-~\p{P}]+/gu) || [];
  for (const word of words) {
    for (const id of tokenIds(word, ids)) {
      const offset = id * width / 2, scale = scales[id];
      for (let j = 0; j < width; j += 2) {
        const byte = rows[offset + j / 2];
        vector[j] += ((byte >> 4) - 7) * scale;
        vector[j + 1] += ((byte & 15) - 7) * scale;
      }
    }
  }
  const magnitude = Math.hypot(...vector);
  if (magnitude) {
    for (let j = 0; j < width; j++) vector[j] /= magnitude;
  }
  return vector;
}
