import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  PIXABAY_SUPPORTED_TYPES,
  PixabayLibraryController,
  matchesPixabayOrientation,
  getPixabayGridColumnCount,
  normalizePixabayMediaType,
  normalizePixabayOrientation,
  sanitizePixabayApiKey,
  isValidPixabayApiKey
} from '../src/main/assets/www/js/engine/pixabayLibrary.js';

test('Pixabay Library only supports image and video types and enforces strict orientation matching', () => {
  assert.deepEqual(PIXABAY_SUPPORTED_TYPES, ['image', 'video']);
  assert.equal(normalizePixabayMediaType('image'), 'image');
  assert.equal(normalizePixabayMediaType('video'), 'video');
  assert.equal(normalizePixabayMediaType('audio'), 'image');

  assert.equal(normalizePixabayOrientation('landscape'), 'landscape');
  assert.equal(normalizePixabayOrientation('horizontal'), 'landscape');
  assert.equal(normalizePixabayOrientation('portrait'), 'portrait');
  assert.equal(normalizePixabayOrientation('vertical'), 'portrait');
  assert.equal(normalizePixabayOrientation('all'), 'all');
  assert.equal(normalizePixabayOrientation(''), 'all');

  // Landscape, Portrait, and All orientation dimension checks
  assert.equal(matchesPixabayOrientation(1920, 1080, 'landscape'), true);
  assert.equal(matchesPixabayOrientation(1080, 1920, 'landscape'), false);
  assert.equal(matchesPixabayOrientation(1080, 1080, 'landscape'), false);

  assert.equal(matchesPixabayOrientation(1080, 1920, 'portrait'), true);
  assert.equal(matchesPixabayOrientation(1920, 1080, 'portrait'), false);
  assert.equal(matchesPixabayOrientation(1080, 1080, 'portrait'), false);
  assert.equal(matchesPixabayOrientation(0, 1080, 'portrait'), false);

  assert.equal(matchesPixabayOrientation(1080, 1920, 'all'), true);
  assert.equal(matchesPixabayOrientation(1920, 1080, 'all'), true);
  assert.equal(matchesPixabayOrientation(1080, 1080, 'all'), true);
  assert.equal(matchesPixabayOrientation(0, 1080, 'all'), false);

  // Uniform grid regardless of orientation (no 3-4 portrait vs 2 landscape split)
  assert.equal(getPixabayGridColumnCount('portrait', 390), 2);
  assert.equal(getPixabayGridColumnCount('landscape', 390), 2);
  assert.equal(getPixabayGridColumnCount('all', 390), 2);
  assert.equal(getPixabayGridColumnCount('portrait', 600), 3);
  assert.equal(getPixabayGridColumnCount('landscape', 600), 3);
});

test('PixabayLibraryController separates image & video state and strictly filters incoming results by orientation', async () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    AndroidBridge: {
      searchPixabayMediaAsync: (reqId, mediaType, _q, orientation) => {
        queueMicrotask(() => {
          ctrl.handleSearchResult(reqId, {
            ok: true,
            mediaType,
            orientation,
            page: 1,
            nextPage: 2,
            hasMore: true,
            results: [
              { id: '1', mediaType, width: 1080, height: 1920, title: 'Portrait Item', thumbUrl: 'https://cdn.pixabay.com/p.jpg' },
              { id: '2', mediaType, width: 1920, height: 1080, title: 'Landscape Item', thumbUrl: 'https://cdn.pixabay.com/l.jpg' },
              { id: '3', mediaType, width: 1080, height: 1080, title: 'Square Item', thumbUrl: 'https://cdn.pixabay.com/s.jpg' }
            ]
          });
        });
      }
    }
  };

  let ctrl;
  try {
    ctrl = new PixabayLibraryController({ panels: {} });

    const portImgs = await ctrl.search('image', 'city', { orientation: 'portrait', page: 1 });
    assert.equal(portImgs.length, 1);
    assert.equal(portImgs[0].id, '1');
    assert.equal(ctrl.catalog.video.items.length, 0, 'Video catalog must remain strictly separate from image search');

    const landVids = await ctrl.search('video', 'nature', { orientation: 'landscape', page: 1 });
    assert.equal(landVids.length, 1);
    assert.equal(landVids[0].id, '2');

    const allImgs = await ctrl.search('image', 'city', { orientation: 'all', page: 1 });
    assert.equal(allImgs.length, 3);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('Editor HTML, CSS, & Panels place orientation dropdown right of Cari with uniform grid and 80% preview popup', () => {
  const html = fs.readFileSync(new URL('../src/main/assets/www/editor.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/main/assets/www/css/studio.css', import.meta.url), 'utf8');
  const panelsJs = fs.readFileSync(new URL('../src/main/assets/www/js/ui/panels.js', import.meta.url), 'utf8');

  assert.match(html, /id="sheetStockMedia"/);
  assert.match(html, /id="stockMediaBody"/);
  assert.match(html, /id="modalPixabayPreview"/);
  assert.match(html, /id="imgPxPreviewStage"/);
  assert.match(html, /id="vidPxPreviewStage"/);
  assert.match(html, /id="btnPxPreviewCloseTop"/);
  assert.match(html, /id="btnPxPreviewCloseBottom"/);
  assert.match(html, /id="btnPxPreviewDownload"/);

  assert.match(css, /\.mf-px-orient-select\b/);
  assert.match(css, /\.mf-px-grid\s*\{[\s\S]*?repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(min-width:\s*576px\)[\s\S]*?\.mf-px-grid\s*\{[\s\S]*?repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.doesNotMatch(css, /\.mf-px-grid\.is-portrait/);
  assert.doesNotMatch(css, /\.mf-px-grid\.is-landscape/);
  assert.match(css, /\.mf-px-preview-content[\s\S]*?height:\s*80dvh/);

  assert.match(panelsJs, /id="selPixabayOrientation"/);
  assert.match(panelsJs, />Cari<\/button>\s*\$\{orientationSelectHtml\}/);
  assert.match(panelsJs, /id="frmPixabayApiKey"/);
  assert.match(panelsJs, /id="inpPixabayApiKey"/);
  assert.match(panelsJs, /id="btnSavePixabayApiKey"/);
  assert.match(panelsJs, /id="btnTogglePxKeyConfig"/);
  assert.doesNotMatch(panelsJs, /Portrait \(3–4\/baris\)/);
  assert.doesNotMatch(panelsJs, /Landscape \(2\/baris\)/);
  assert.match(panelsJs, /data-px-preview=/);
  assert.match(panelsJs, /data-px-download=/);

  assert.equal(sanitizePixabayApiKey('  "12345-abc"  '), '12345-abc');
  assert.equal(sanitizePixabayApiKey('PIXABAY_API_KEY=12345-abc'), '12345-abc');
  assert.equal(sanitizePixabayApiKey('your_pixabay_api_key_hereyour_pixabay_api_key_here'), '');
  assert.equal(isValidPixabayApiKey('your_pixabay_api_key_here'), false);
  assert.equal(isValidPixabayApiKey('12345-abcdef'), true);
});
