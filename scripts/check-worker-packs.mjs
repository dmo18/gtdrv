import { chromium } from 'playwright';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serve } from './build.mjs';
import { decodeLevels } from '../src/render/lodpack.js';
import assert from 'node:assert/strict';

const files = (await readdir('dist/lod')).filter(f => f.endsWith('.js'));
assert.ok(files.length);
const browser = await chromium.launch();
const server = await serve(0, resolve('dist'));
try {
  const page = await browser.newPage();
  await page.route('**/probe.html', route => route.fulfill({ contentType:'text/html', body:'<!doctype html>' }));
  await page.goto('http://127.0.0.1:' + server.address().port + '/probe.html');
  await page.evaluate(() => { window.fleet = new Worker('./fleetworker.js', { type:'module' }); });
  for (const file of files) {
    const mod = await import(resolve('dist/lod',file));
    const input = Uint8Array.from(Buffer.from(mod.default,'base64'));
    const expected = decodeLevels(input);
    const actual = await page.evaluate(f => new Promise((ok, fail) => {
      const w = window.fleet;
      w.onmessage = ({data}) => {
        if (!data) return fail(new Error(f));
        const out = {};
        for (const [level, attrs] of Object.entries(data)) {
          out[level] = {};
          for (const [name,a] of Object.entries(attrs)) {
            const bytes = new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
            let str = '';
            for (let i=0;i<bytes.length;i+=8192) str += String.fromCharCode(...bytes.subarray(i,i+8192));
            out[level][name] = btoa(str);
          }
        }
        ok(out);
      };
      w.onerror = () => fail(new Error(f));
      w.postMessage({packUrl:new URL('./lod/'+f,location.href).href});
    }),file);
    for (const [level, attrs] of Object.entries(expected)) {
      for (const [name,a] of Object.entries(attrs)) {
        assert.ok(Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(actual[level][name],'base64')), file+' '+level+' '+name);
      }
    }
  }
  console.log('Identical vehicle packs:', files.length);
} finally {
  await browser.close();
  server.close();
}
