import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript-vue';

function fixture(reduced = false) {
  const frames = new Map(); let id = 0, time = 0;
  const context = { exports: {}, document: { hidden: false }, window: { matchMedia: () => ({ matches: !reduced }) },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; }, cancelAnimationFrame(key) { frames.delete(key); } };
  const source = ts.transpileModule(readFileSync(new URL('../src/navigation/scroll-animation.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(source, context);
  const el = { isConnected: true, scrollLeft: 0, scrollTop: 0, scrollWidth: 100, clientWidth: 100,
    scrollHeight: 2000, clientHeight: 200, scrollTo({ left, top }) { this.scrollLeft = left; this.scrollTop = top; } };
  return { el, frames, animation: context.exports.createScrollAnimation(), step() {
    time += 16; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(time));
  } };
}
test('retargets the same animation and settles at the latest position', () => {
  const f = fixture(); f.animation.scroll(f.el, 0, 500); f.step();
  assert.ok(f.el.scrollTop > 0 && f.el.scrollTop < 500);
  f.animation.scroll(f.el, 0, 900); assert.equal(f.frames.size, 1);
  for (let i = 0; i < 100; i++) f.step();
  assert.equal(f.el.scrollTop, 900); assert.equal(f.frames.size, 0);
});
test('reduced motion and cleanup', () => {
  const f = fixture(true); f.animation.scroll(f.el, 0, 500);
  assert.equal(f.el.scrollTop, 500); assert.equal(f.frames.size, 0);
  const g = fixture(); g.animation.scroll(g.el, 0, 500); g.animation.stop(); assert.equal(g.frames.size, 0);
});
