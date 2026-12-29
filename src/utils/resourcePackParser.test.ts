import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  extractPngDataUrl,
  mapPackFormatToMcHint,
  parseResourcePackArchive,
  stripMcFormatting,
} from './resourcePackParser';

test('mapPackFormatToMcHint resolves modern and legacy pack_format numbers', () => {
  assert.equal(mapPackFormatToMcHint(34), '1.21–1.21.1');
  assert.equal(mapPackFormatToMcHint(46), '1.21.4');
  assert.equal(mapPackFormatToMcHint(15), '1.20–1.20.1');
  assert.equal(mapPackFormatToMcHint(0), undefined);
});

test('stripMcFormatting removes section formatting codes and handles JSON text components', () => {
  assert.equal(stripMcFormatting('§aFaithful §l32x'), 'Faithful 32x');
  assert.equal(
    stripMcFormatting({ text: '§eFresh ', extra: [{ text: 'Animations' }] }),
    'Fresh Animations'
  );
});

test('parseResourcePackArchive reads pack.mcmeta and extracts pack.png data URL', async () => {
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR42mNk+M9QzwAEjDAGACc0AwU45h0VAAAAAElFTkSuQmCC';
  const pngBytes = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));

  const zip = new JSZip();
  zip.file('pack.mcmeta', JSON.stringify({ pack: { pack_format: 34, description: '§bClean Textures' } }));
  zip.file('pack.png', pngBytes);
  const archiveBytes = await zip.generateAsync({ type: 'uint8array' });

  const parsed = await parseResourcePackArchive('Faithful_32x_1.21.1.zip', archiveBytes);
  assert.equal(parsed.packFormat, 34);
  assert.equal(parsed.mcVersionHint, '1.21–1.21.1');
  assert.equal(parsed.description, 'Clean Textures');
  assert.ok(parsed.iconDataUrl?.startsWith('data:image/png;base64,'));
  assert.equal(extractPngDataUrl(new Uint8Array([1, 2, 3, 4])), undefined);
});
