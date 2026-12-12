import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import snapshot from '../src/main/assets/www/js/engine/motionSnapshot.js';
import { assetPreset, downloadMotion, motionCards, motionCard, syncMotions, validMotion } from '../src/main/assets/www/js/engine/lukrisAssets.js';
import { KeyframeEngine as engine } from '../src/main/assets/www/js/engine/keyframeEngine.js';
import { createEmptyProject, serializeProject, deserializeProject } from '../src/main/assets/www/js/storage/projectStorage.js';

test('314 unique GIF cards reach the proper tabs without masking local IDs', () => {
  const all = type => ['in','combo','out'].flatMap(cat => motionCards(type, cat));
  assert.equal(snapshot.length, 314);
  assert.equal(new Set(snapshot.map(p => p.id)).size, 314);
  assert.equal(all('text').length, 286);
  assert.equal(all('video').length, 209);
  assert.equal(all('audio').length, 0);
  assert.equal(assetPreset('fadeIn'), undefined);
  for (const p of snapshot) {
    assert.equal(all('text').includes(p), p.target !== 'visual');
    assert.equal(all('image').includes(p), p.target !== 'text');
    const html = motionCard(p, null, s => s);
    assert.ok(html.includes('data-anim-preview="assets_' + p.id + '"'));
    assert.match(html, /<button[^>]+>\s*<img[^>]+>\s*<span class="lk-play"/);
    const gif = readFileSync(new URL('../src/main/assets/www/assets/motion/' + p.id + '.gif', import.meta.url));
    assert.equal(gif.toString('ascii', 0, 6), 'GIF89a');
    assert.ok(gif.includes('NETSCAPE2.0'));
  }
});

test('all 314 animations produce editable, bounded tracks and survive project reload', () => {
  const project = createEmptyProject('Assets', {fps:60});
  for (const p of snapshot) {
    assert.ok(validMotion(p),p.id);
    const id = 'assets_' + p.id;
    const layer = {id, type:p.target === 'text' ? 'text' : 'image', startFrame:50,
      endFrame:450, transform:{x:110,y:80,scaleX:2,scaleY:2,opacity:.7}, keyframes:{}};
    engine.applyPreset(layer,id,1280,720,Math.round(p.durationFrames/2));
    assert.equal(engine.getPresetCategory(id),p.cat);
    const points = Object.values(layer.keyframes).flat();
    assert.ok(points.length >= 2,p.id);
    for (const point of points) {
      assert.equal(point.presetTag,p.cat);
      assert.ok(point.frame>=50 && point.frame<=450,p.id);
      assert.ok(Number.isFinite(point.value) || /^#[0-9a-f]{6}$/i.test(point.value),p.id);
    }
    for(const f of [50,71,207,439,450]) {
      assert.ok(Object.values(engine.getTransformAtFrame(layer,f)).every(Number.isFinite),p.id);
    }
    if (p.particleSpec) assert.equal(engine.hasParticleAnimation(layer),true);
    project.layers.push(layer);
  }
  const restored = deserializeProject(serializeProject(project));
  assert.equal(restored.layers.length,314);
  restored.layers.forEach((l,i) => assert.deepEqual(l.keyframes,project.layers[i].keyframes));
});

test('download combines duplicate requests, handles offline and rejects mismatched data', async () => {
  const id='assets_textPopBounce';
  const p=assetPreset(id);
  let calls=0;
  const fetcher=async url=>{
    calls++;
    assert.equal(url,'https://lukris-ollama.hf.space/api/v1/presets/textPopBounce');
    return Response.json({preset:{...p,label:'Test pop'}});
  };
  const [first,second]=await Promise.all([downloadMotion(id,fetcher),downloadMotion(id,fetcher)]);
  assert.equal(calls,1);
  assert.equal(first.offline,false);
  assert.equal(first.item,second.item);
  for (const fail of [async()=>{throw Error('offline')},async()=>Response.json({preset:snapshot[1]}),
    async()=>Response.json({preset:{...p,keyframes:{bad:[{frame:1,value:0}]}}})]) {
    const fallback=await downloadMotion(id,fail);
    assert.equal(fallback.offline,true);
    assert.equal(fallback.item.label,'Test pop');
  }
});

test('sync follows both pages and never publishes partial results', async () => {
  const pages=[];
  const read=async url=>{
    const page=Number(new URL(url).searchParams.get('page'));
    pages.push(page);
    return Response.json({items:snapshot.slice((page-1)*300,page*300),meta:{page,total:314,hasNext:page===1}});
  };
  assert.equal(await syncMotions(async url=>url.endsWith('=2') ? new Response(null,{status:503}) : read(url)),false);
  assert.equal(await syncMotions(read),true);
  assert.deepEqual(pages,[1,1,2]);
});

test('manual transforms and independent in/out tracks survive retiming and clear', () => {
  const layer={type:'text',startFrame:10,endFrame:190,transform:{scaleX:2,opacity:.8},keyframes:{}};
  engine.setKeyframe(layer,'y',20,25);
  engine.applyPreset(layer,'assets_textPopBounce',1280,720,60);
  assert.equal(layer.keyframes.scaleX[0].value,.5);
  assert.equal(layer.keyframes.scaleX.at(-1).frame,70);
  engine.applyPreset(layer,'assets_textFadeDown',1280,720,30);
  engine.applyPreset(layer,'assets_textPopBounce',1280,720,24);
  assert.equal(layer.keyframes.scaleX.at(-1).frame,34);
  engine.clearPresetCategory(layer,'in');
  assert.ok(layer.keyframes.y.some(pt=>!pt.presetTag && pt.value===25));
  assert.ok(layer.keyframes.opacity.some(pt=>pt.presetTag==='out' && pt.frame===190));
});
