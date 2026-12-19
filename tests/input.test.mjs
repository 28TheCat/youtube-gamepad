import { moduleSource } from '../scripts/test-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = moduleSource('src/input/gamepad.ts');
function setup(location = { pathname: '/' }, temporarySpeed, canRepeatMedia, scroll, canHandleInput, inputContext) {
  const actions = [], ends = [], connections = [], listeners = {}, documentListeners = {}, classes = new Set(), pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  let frame, currentTime = 0;
  const keyListeners = [];
  const window = { dispatchEvent(e) { if (e.type === 'yt-gamepad-button-end') ends.push({ ...e.detail }); else if ('connected' in e.detail) connections.push(e.detail.connected); else if (e.detail.action) actions.push(e.detail.action); }, addEventListener(name, fn) { listeners[name] = fn; if (name === 'keydown') keyListeners.push(fn); } };
  const document = { hidden: false, hasFocus: () => true, documentElement: { dataset: {}, classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } } }, addEventListener(name, fn) { documentListeners[name] = fn; } };
  const contextNavigator = { getGamepads: () => [pad] };
  runInNewContext(source, { window, document, location, performance: { now: () => currentTime }, navigator: contextNavigator, requestAnimationFrame(fn) { frame = fn; }, CustomEvent: class { constructor(name, data) { this.type = name; this.detail = data.detail; } } });
  if (temporarySpeed || canRepeatMedia || scroll || canHandleInput || inputContext) window.YTGamepadInputModule.create({ runtime: window.YTGamepadRuntime, controllerStyle: window.YTGamepadControllerStyle,
    isSearchOpen: () => !!(window.YTGamepadMenu?.opened && window.YTGamepadMenu.state.view === 'search'), temporarySpeed, canRepeatMedia, scroll, canHandleInput, inputContext });
  return { pad, actions, ends, connections, window, document, classes, listeners, documentListeners,
    key(key, values = {}) {
      const event = { key, isTrusted: true, defaultPrevented: false, stopped: false,
        preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...values };
      for (const listener of keyListeners) { listener(event); if (event.stopped) break; }
      return event;
    }, setPads(pads) { contextNavigator.getGamepads = () => pads; }, tick(time) { currentTime = time; frame(time); } };
}

test('playback seeking and volume repeat with configured timing and end once on release', () => {
  for (const [button, action] of [[4, 'seekBack'], [5, 'seekForward'], [6, 'volumeDown'], [7, 'volumeUp']]) {
    const s = setup({ pathname: '/watch' });
    s.window.YTGamepadInput.configure({ repeatDelay: 500, repeatInterval: 200 }); s.tick(0);
    s.pad.buttons[button].pressed = true; s.tick(10); s.tick(509);
    assert.deepEqual(s.actions, [action]); assert.equal(s.window.YTGamepadInput.isHeld(action), true);
    s.tick(510); s.tick(709); s.tick(710);
    assert.deepEqual(s.actions, [action, action, action]);
    s.pad.buttons[button].pressed = false; s.tick(720); s.tick(1000);
    assert.deepEqual(s.ends, [{ action, cancelled: false }]);
    assert.equal(s.window.YTGamepadInput.isHeld(action), false);
  }
});

test('playback hold follows remapping while confirm, back, pause and menu remain once per press', () => {
  const s = setup({ pathname: '/watch' });
  s.window.YTGamepadInput.configure({ bindings: { seekForward: 8 } }); s.tick(0);
  s.pad.buttons[8].pressed = true; s.tick(10); s.tick(360);
  assert.deepEqual(s.actions, ['seekForward', 'seekForward']);
  s.pad.buttons[8].pressed = false; s.tick(400);
  for (const [button, action] of [[0, 'confirm'], [1, 'back'], [2, 'playPause'], [9, 'help']]) {
    const start = s.actions.length;
    s.pad.buttons[button].pressed = true; s.tick(1000); s.tick(2000); s.tick(3000);
    assert.deepEqual(s.actions.slice(start), [action]);
    s.pad.buttons[button].pressed = false; s.tick(3100);
  }
});

test('browsing shoulder buttons do not repeat category changes', () => {
  const s = setup(); s.pad.buttons[5].pressed = true; s.tick(0); s.tick(500); s.tick(1000);
  assert.deepEqual(s.actions, ['seekForward']); assert.deepEqual(s.ends, []);
});

test('open prompts follow the same layout and shortcut overrides as controller input', () => {
  const route = { pathname: '/' };
  const s = setup(route);
  const style = s.window.YTGamepadControllerStyle;
  const prompts = ['popup', 'help', 'footer'].map(() => {
    const attributes = new Map();
    const node = { textContent: '', getAttribute: key => attributes.get(key) ?? null,
      setAttribute: (key, value) => attributes.set(key, value) };
    style.register({ querySelectorAll: () => [node] });
    return style.bind(node, 'A Confirm · B Back');
  });
  const labels = value => assert.deepEqual(prompts.map(node => node.textContent), Array(3).fill(value));
  s.window.YTGamepadInput.configure({
    bindingLayouts: { browse: { confirm: 1, back: 0 }, watch: { confirm: 3, search: 0 } },
    shortcutLayouts: { browse: { B: 'm', Select: 'Enter' } }
  });
  labels('Select Confirm · A Back');
  s.tick(0);
  s.pad.buttons[8].pressed = true; s.tick(10);
  assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[8].pressed = false;
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  s.tick(20); labels('B Confirm · A Back');
  s.pad.buttons[1].pressed = true; s.tick(30);
  assert.deepEqual(s.actions, ['confirm', 'confirm']);
  s.pad.buttons[1].pressed = false;
  s.window.YTGamepadMenu.opened = false;
  route.pathname = '/watch';
  s.tick(40); labels('Y Confirm · B Back');
  s.pad.buttons[3].pressed = true; s.tick(50);
  assert.deepEqual(s.actions, ['confirm', 'confirm', 'confirm']);
});

test('Shorts select watch bindings and repeat playback media actions', () => {
  const s = setup({ pathname: '/shorts/JnICtQ9VHJ8' });
  s.window.YTGamepadInput.configure({ bindingLayouts: { watch: { seekForward: 8 }, browse: { seekForward: 5 } } });
  s.tick(0); s.pad.buttons[8].pressed = true; s.tick(10); s.tick(360);
  assert.deepEqual(s.actions, ['seekForward', 'seekForward']);
  s.pad.buttons[8].pressed = false; s.tick(400);
  assert.equal(s.window.YTGamepadInput.isHeld('seekForward'), false);
});

test('page shortcuts preserve direct playback controls, switch by layout and yield to settings navigation', () => {
  const route = { pathname: '/watch' }, s = setup(route);
  let settingsOpen = false;
  s.document.querySelector = () => ({ hasAttribute: () => settingsOpen });
  s.window.YTGamepadInput.configure({ shortcutLayouts: { watch: { X: 'm', Select: 'c' }, browse: { X: ' ' } } });
  s.tick(0);
  s.pad.buttons[2].pressed = true; s.tick(10);
  assert.equal(s.actions.at(-1), 'playPause');
  s.pad.buttons[2].pressed = false; s.tick(20);
  s.pad.buttons[8].pressed = true; s.tick(30);
  assert.equal(s.actions.at(-1), 'captions');
  s.pad.buttons[8].pressed = false; s.tick(40);
  settingsOpen = true;
  s.pad.buttons[8].pressed = true; s.tick(50);
  assert.deepEqual(s.actions, ['playPause', 'captions']);
  s.pad.buttons[8].pressed = false; s.tick(60);
  settingsOpen = false; route.pathname = '/'; s.tick(70);
  s.pad.buttons[2].pressed = true; s.tick(80);
  assert.equal(s.actions.at(-1), 'playPause');
});

test('watch and Shorts protect each single-button media action after remapping', () => {
  for (const pathname of ['/watch', '/shorts/JnICtQ9VHJ8']) {
    const s = setup({ pathname });
    s.window.YTGamepadInput.configure({
      bindingLayouts: { watch: { seekForward: 8 } },
      shortcutLayouts: { watch: { X: 'm', LB: 'c', Select: 'c', LT: 'm', RT: 'm' } }
    });
    s.tick(0);
    for (const [index, button] of [2, 4, 8, 6, 7].entries()) {
      s.pad.buttons[button].pressed = true; s.tick(20 * index + 10);
      s.pad.buttons[button].pressed = false; s.tick(20 * index + 20);
    }
    assert.deepEqual(s.actions, ['playPause', 'seekBack', 'seekForward', 'volumeDown', 'volumeUp']);
  }
});

test('a new layer cancels a media hold and closing it cannot resume the held button', () => {
  let allowed = true;
  const s = setup({ pathname: '/watch' }, undefined, () => allowed);
  s.pad.buttons[5].pressed = true; s.tick(0); allowed = false; s.tick(100);
  assert.deepEqual(s.ends, [{ action: 'seekForward', cancelled: true }]);
  allowed = true; s.tick(1000); assert.deepEqual(s.actions, ['seekForward']);
  s.pad.buttons[5].pressed = false; s.tick(1100);
  s.pad.buttons[5].pressed = true; s.tick(1200); s.tick(1550);
  assert.deepEqual(s.actions, ['seekForward', 'seekForward', 'seekForward']);
});

test('loss of input ownership cancels a seek once and suppresses presses until neutral', () => {
  let allowed = true;
  const s = setup({ pathname: '/watch' }, undefined, undefined, undefined, () => allowed);
  s.pad.buttons[5].pressed = true; s.tick(0);
  allowed = false;
  s.pad.buttons[0].pressed = true; s.tick(150);
  allowed = true; s.tick(300);
  assert.deepEqual(s.actions, ['seekForward']);
  assert.deepEqual(s.ends, [{ action: 'seekForward', cancelled: true }]);
  s.pad.buttons[5].pressed = false; s.pad.buttons[0].pressed = false; s.tick(316);
  s.pad.buttons[0].pressed = true; s.tick(332);
  assert.deepEqual(s.actions, ['seekForward', 'confirm']);
});

test('polling detects lost focus and same-layout route changes without browser events', () => {
  for (const interrupt of [
    (s) => { s.document.hasFocus = () => false; },
    (_s, location) => { location.search = '?v=second'; }
  ]) {
    const location = { pathname: '/watch', search: '?v=first' };
    const deltas = [], s = setup(location, undefined, undefined, delta => deltas.push(delta));
    s.pad.axes = [0, -1, 0, 1]; s.tick(0);
    interrupt(s, location); s.tick(150);
    s.document.hasFocus = () => true; s.tick(230);
    assert.deepEqual(s.actions, ['up']);
    assert.equal(deltas.length, 2);
    assert.equal(deltas.at(-1), 0);
    s.pad.axes = [0, 0, 0, 0]; s.tick(246);
    s.pad.axes = [0, -1, 0, 1]; s.tick(262);
    assert.deepEqual(s.actions, ['up', 'up']);
    assert.ok(deltas.at(-1) > 0);
  }
});

test('a new input layer can accept fresh buttons without inheriting held sticks', () => {
  let context = 'page';
  const deltas = [];
  const s = setup(undefined, undefined, undefined, delta => deltas.push(delta), undefined, () => context);
  s.pad.axes = [0, 1, 0, 1]; s.tick(0);
  context = 'menu';
  s.pad.buttons[0].pressed = true; s.tick(150);
  context = 'page'; s.tick(230);
  assert.deepEqual(s.actions, ['down', 'confirm']);
  assert.equal(deltas.length, 2);
  assert.equal(deltas.at(-1), 0);
  s.pad.axes = [0, 0, 0, 0]; s.tick(246);
  s.pad.axes = [0, 1, 0, 1]; s.tick(262);
  assert.deepEqual(s.actions, ['down', 'confirm', 'down']);
  assert.ok(deltas.at(-1) > 0);
});

test('interruption cancels pending media input immediately and requires a fresh press', () => {
  for (const cancel of [
    s => s.listeners.blur(), s => s.documentListeners.pointerdown({ isTrusted: true, pointerType: 'mouse' }),
    s => s.documentListeners['yt-navigate-start'](), s => s.window.YTGamepadInput.configure({ enabled: false }),
    s => s.listeners.gamepaddisconnected({ gamepad: { index: 0 } }), s => s.window.YTGamepadInput.destroy(),
    s => { s.pad.buttons[1].pressed = true; s.tick(100); }
  ]) {
    const s = setup({ pathname: '/watch' }); s.pad.buttons[5].pressed = true; s.tick(0);
    cancel(s); s.tick(500);
    assert.deepEqual(s.ends, [{ action: 'seekForward', cancelled: true }]);
    assert.equal(s.actions.filter(action => action === 'seekForward').length, 1);
  }
});

test('route changes switch layouts and require held buttons to release first', () => {
  const location = { pathname: '/' }, s = setup(location);
  s.window.YTGamepadInput.configure({ bindingLayouts: { browse: { confirm: 1, back: 0 }, watch: { confirm: 2, playPause: 0 } } });
  s.tick(0);
  s.pad.buttons[1].pressed = true; s.tick(16);
  assert.deepEqual(s.actions, ['confirm']);
  location.pathname = '/watch'; s.tick(32);
  assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[1].pressed = false; s.tick(48);
  s.pad.buttons[2].pressed = true; s.tick(64);
  assert.deepEqual(s.actions, ['confirm', 'confirm']);
  s.pad.buttons[2].pressed = false; s.tick(80);
  s.pad.buttons[0].pressed = true; s.tick(96);
  assert.deepEqual(s.actions, ['confirm', 'confirm', 'playPause']);
  location.pathname = '/results'; s.tick(112);
  s.pad.buttons[0].pressed = false; s.tick(128);
  s.pad.buttons[0].pressed = true; s.tick(144);
  assert.deepEqual(s.actions, ['confirm', 'confirm', 'playPause', 'back']);
});

test('connection state is detected while disabled and only emits on changes', () => {
  const s = setup(); s.window.YTGamepadInput.configure({ enabled: false });
  s.tick(0); s.tick(16);
  assert.equal(s.window.YTGamepadInput.connected, true);
  s.pad.connected = false; s.tick(32);
  s.pad.connected = true; s.tick(48);
  assert.deepEqual(s.connections, [true, false, true]);
});
test('confirm fires once per press, then rearms on release', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0); s.tick(16);
  assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[0].pressed = false; s.tick(32); s.pad.buttons[0].pressed = true; s.tick(48);
  assert.deepEqual(s.actions, ['confirm', 'confirm']);
});

test('R3 requires a hold and releases temporary speed immediately', () => {
  const calls = [], s = setup({ pathname: '/watch' }, held => { calls.push(held); return held; });
  s.tick(0); s.pad.buttons[11].pressed = true; s.tick(10); s.tick(359);
  assert.deepEqual(calls, []);
  s.tick(360); assert.deepEqual(calls, [true]);
  s.pad.buttons[11].pressed = false; s.tick(370);
  assert.deepEqual(calls, [true, false]); assert.deepEqual(s.actions, []);
});

test('cancelled speed cannot restart until R3 is released, including after closing search', () => {
  const calls = []; let allowed = true;
  const s = setup({ pathname: '/watch' }, held => { calls.push(held); return held && allowed; });
  s.pad.buttons[11].pressed = true; s.tick(0); s.tick(350);
  allowed = false; s.tick(366); allowed = true; s.tick(700);
  assert.deepEqual(calls, [true, true, false]);
  s.pad.buttons[11].pressed = false; s.tick(716);
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  s.pad.buttons[11].pressed = true; s.tick(732); s.tick(1200);
  assert.equal(s.actions.at(-1), 'keyboardCandidates');
  s.window.YTGamepadMenu.opened = false; s.tick(1600);
  assert.deepEqual(calls, [true, true, false]);
  s.pad.buttons[11].pressed = false; s.tick(1616);
  s.pad.buttons[11].pressed = true; s.tick(1632); s.tick(1982);
  assert.equal(calls.at(-1), true);
});

test('R3 speed is cancelled by other actions, blur, disconnect, disabling and destruction', () => {
  for (const cancel of [s => { s.pad.buttons[9].pressed = true; s.tick(400); },
    s => s.listeners.blur(), s => s.listeners.gamepaddisconnected({ gamepad: s.pad }),
    s => s.window.YTGamepadInput.configure({ enabled: false }), s => s.window.YTGamepadInput.destroy()]) {
    const calls = [], s = setup({ pathname: '/watch' }, held => { calls.push(held); return held; });
    s.pad.buttons[11].pressed = true; s.tick(0); s.tick(350); cancel(s);
    assert.equal(calls.at(-1), false);
  }
});

test('R3 speed respects custom playback bindings and is inactive while browsing', () => {
  const calls = [], s = setup({ pathname: '/watch' }, held => { calls.push(held); return held; });
  s.window.YTGamepadInput.configure({ bindings: { help: 11 } }); s.tick(0);
  s.pad.buttons[11].pressed = true; s.tick(16); s.tick(500);
  assert.deepEqual(s.actions, ['help']); assert.deepEqual(calls, []);
  const browse = setup({ pathname: '/' }, held => { calls.push(held); return held; });
  browse.pad.buttons[11].pressed = true; browse.tick(0); browse.tick(500);
  assert.deepEqual(calls, []);
});

test('an R3 hold cannot cross video routes even before the hold threshold', () => {
  const calls = [], location = { pathname: '/watch', search: '?v=first' };
  const s = setup(location, held => { calls.push(held); return held; });
  s.pad.buttons[11].pressed = true; s.tick(0);
  location.search = '?v=next'; s.tick(200); s.tick(500);
  assert.deepEqual(calls, [false]);
  s.pad.buttons[11].pressed = false; s.tick(516);
  s.pad.buttons[11].pressed = true; s.tick(532); s.tick(882);
  assert.equal(calls.at(-1), true);
});

test('only the primary standard controller sends actions until it disconnects', () => {
  const s = setup(); s.pad.id = 'Xbox Wireless Controller';
  const ps = { ...s.pad, id: 'DualSense Wireless Controller', index: 1, buttons: s.pad.buttons.map(() => ({ pressed: false })) };
  s.setPads([s.pad, ps]); s.tick(0);
  assert.equal(s.window.YTGamepadControllerStyle.family, 'xbox');
  ps.buttons[0].pressed = true; s.tick(16);
  assert.equal(s.window.YTGamepadControllerStyle.family, 'xbox');
  assert.deepEqual(s.actions, []);
  s.pad.buttons[0].pressed = true; s.tick(24);
  assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[0].pressed = false;
  s.tick(32);
  assert.deepEqual(s.actions, ['confirm']);
  assert.equal(s.window.YTGamepadControllerStyle.family, 'xbox');
  s.pad.connected = false; s.tick(48);
  assert.equal(s.window.YTGamepadControllerStyle.family, 'playstation');
  assert.deepEqual(s.actions, ['confirm']);
  ps.buttons[0].pressed = false; s.tick(64);
  s.pad.connected = true;
  s.pad.buttons[0].pressed = true; s.tick(80);
  assert.deepEqual(s.actions, ['confirm']);
  ps.buttons[0].pressed = true; s.tick(96);
  assert.deepEqual(s.actions, ['confirm', 'confirm']);
  s.pad.connected = false; ps.connected = false; s.tick(112);
  assert.equal(s.window.YTGamepadControllerStyle.family, 'generic');
});
test('Y opens search once per press', () => {
  const s = setup(); s.pad.buttons[3].pressed = true; s.tick(0); s.tick(16);
  assert.deepEqual(s.actions, ['search']);
  s.pad.buttons[3].pressed = false; s.tick(32); s.pad.buttons[3].pressed = true; s.tick(48);
  assert.deepEqual(s.actions, ['search', 'search']);
});

test('deadzone and held direction repeat', () => {
  const s = setup(); s.pad.axes[0] = .2; s.tick(0); assert.equal(s.actions.length, 0);
  s.pad.axes[0] = .8; s.tick(10); s.tick(100); s.tick(360); s.tick(500);
  assert.deepEqual(s.actions, ['right', 'right', 'right']);
});
test('home D-pad taps respond immediately and holds repeat after 350 ms at 140 ms intervals', () => {
  const s = setup();
  s.pad.buttons[13].pressed = true; s.tick(0); s.tick(150); s.tick(349);
  assert.deepEqual(s.actions, ['down']);
  s.tick(350); s.tick(489);
  assert.deepEqual(s.actions, ['down', 'down']);
  s.tick(490);
  s.pad.buttons[13].pressed = false; s.tick(500);
  s.pad.buttons[13].pressed = true; s.tick(510);
  assert.deepEqual(s.actions, ['down', 'down', 'down', 'down']);
});

test('home shallow tilts move once and easing off a deep tilt stops repeats', () => {
  for (const rightHandMode of [false, true]) {
    const s = setup(), axis = rightHandMode ? 2 : 0;
    s.window.YTGamepadInput.configure({ rightHandMode }); s.tick(0);
    s.pad.axes[axis] = .5; s.tick(10); s.tick(360); s.tick(900);
    assert.deepEqual(s.actions, ['right']);
    s.pad.axes[axis] = .85; s.tick(920);
    s.pad.axes[axis] = .45; s.tick(1100);
    assert.deepEqual(s.actions, ['right', 'right']);
  }
});

test('home respects slower custom timing and preserves menu repeat settings', () => {
  const s = setup();
  s.window.YTGamepadInput.configure({ repeatDelay: 500, repeatInterval: 200 }); s.tick(0);
  s.pad.buttons[12].pressed = true; s.tick(10); s.tick(360); s.tick(510); s.tick(650); s.tick(710);
  assert.deepEqual(s.actions, ['up', 'up', 'up']);
  const menu = setup(undefined, undefined, undefined, undefined, undefined, () => 'menu:main');
  menu.pad.axes[0] = .5; menu.tick(0); menu.tick(150); menu.tick(230);
  assert.deepEqual(menu.actions, ['right', 'right', 'right']);
});

test('diagonal stick jitter preserves direction and repeat timing while deliberate turns respond immediately', () => {
  for (const rightHandMode of [false, true]) {
    for (const sign of [-1, 1]) {
      const s = setup({ pathname: '/results' }), axis = rightHandMode ? 2 : 0;
      const horizontal = sign > 0 ? 'right' : 'left', vertical = sign > 0 ? 'down' : 'up';
      s.window.YTGamepadInput.configure({ rightHandMode, repeatDelay: 150, repeatInterval: 80 });
      s.tick(0);
      const move = (x, y, time) => { s.pad.axes[axis] = x * sign; s.pad.axes[axis + 1] = y * sign; s.tick(time); };
      move(.61, .6, 10);
      move(.6, .61, 30); move(.61, .6, 60); move(.6, .61, 100);
      assert.deepEqual(s.actions, [horizontal]);
      s.tick(160); s.tick(239); s.tick(240);
      assert.deepEqual(s.actions, [horizontal, horizontal, horizontal]);
      move(.5, .9, 250);
      move(.61, .6, 260); move(.6, .61, 280);
      assert.equal(s.actions.length, 4); assert.equal(s.actions.at(-1), vertical);
      move(0, -.9, 290);
      assert.equal(s.actions.at(-1), sign > 0 ? 'up' : 'down');
      move(0, 0, 300); move(.61, .6, 310);
      assert.equal(s.actions.at(-1), horizontal);
      s.pad.buttons[12].pressed = true; s.tick(320);
      assert.equal(s.actions.at(-1), 'up', 'D-pad retains priority over the stick');
    }
  }
});

test('disabled input emits no actions', () => {
  const s = setup(); s.window.YTGamepadInput.configure({ enabled: false }); s.pad.buttons[0].pressed = true; s.tick(0);
  assert.deepEqual(s.actions, []);
});
test('nonstandard mapping is ignored', () => {
  const s = setup(); s.pad.mapping = ''; s.pad.buttons[0].pressed = true; s.tick(0);
  assert.deepEqual(s.actions, []);
});

test('only controller activity enters gamepad mode; real mouse motion restores mouse mode', () => {
  const s = setup(), active = () => s.classes.has('ytg-gamepad-input');
  s.tick(0); assert.equal(active(), false);
  s.pad.axes[0] = .8; s.tick(16); assert.equal(active(), true);
  const move = s.documentListeners.mousemove;
  move({ isTrusted: false, movementX: 10 }); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 20, clientY: 30, movementX: 0, movementY: 0 }); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 20, clientY: 30, movementX: 0, movementY: 0 }); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 21, clientY: 30, movementX: 0, movementY: 0 }); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 28, clientY: 30, movementX: 0, movementY: 0 }); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 44, clientY: 30, movementX: 0, movementY: 0 }); assert.equal(active(), false);
  s.tick(400); assert.equal(active(), false); // Held stick cannot steal ownership back.
  s.pad.axes[0] = 0; s.tick(416); s.pad.axes[0] = .8; s.tick(432); assert.equal(active(), true);
  move({ isTrusted: true, clientX: 68, clientY: 30, movementX: 24, movementY: 0 }); assert.equal(active(), false);
});

test('disable and disconnect restore the mouse', () => {
  for (const release of [s => s.window.YTGamepadInput.configure({ enabled: false }), s => { s.pad.connected = false; s.tick(16); }]) {
    const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
    assert.equal(s.classes.has('ytg-gamepad-input'), true);
    release(s); assert.equal(s.classes.has('ytg-gamepad-input'), false);
  }
});

test('jitter does not accumulate into a switch; click, wheel and keyboard take ownership immediately', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
  for (let i = 0; i < 30; i++) s.documentListeners.mousemove({ isTrusted: true, movementX: i % 2 ? -1 : 1, movementY: 0, timeStamp: i * 10, clientX: 0, clientY: 0 });
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad');
  s.documentListeners.pointerdown({ isTrusted: true, pointerType: 'mouse' });
  assert.equal(s.window.YTGamepadInput.mode, 'mouse');
  s.tick(400); assert.equal(s.actions.length, 1);
  s.pad.buttons[0].pressed = false; s.tick(416); s.pad.buttons[0].pressed = true; s.tick(432);
  s.documentListeners.keydown({ isTrusted: true, key: 'Tab' }); assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  s.documentListeners.wheel({ isTrusted: true }); assert.equal(s.window.YTGamepadInput.mode, 'mouse');
});

test('route, focus and visibility interruptions preserve hints but cancel held input until neutral', () => {
  for (const interrupt of [s => s.listeners.blur(), s => s.listeners.popstate(), s => s.listeners.pagehide(),
    s => s.documentListeners['yt-navigate-start'](), s => s.documentListeners['yt-navigate-finish'](),
    s => { s.document.hidden = true; s.documentListeners.visibilitychange(); s.document.hidden = false; }]) {
    const s = setup(); s.pad.axes[0] = .8; s.tick(0);
    interrupt(s); s.tick(500);
    assert.equal(s.window.YTGamepadInput.mode, 'gamepad');
    assert.equal(s.actions.length, 1);
    s.pad.axes[0] = 0; s.tick(516); s.pad.axes[0] = .8; s.tick(532);
    assert.equal(s.actions.length, 2);
    s.key('Tab'); s.documentListeners.keydown({ isTrusted: true, key: 'Tab' });
    interrupt(s); assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  }
});

test('matching keyboard echoes do not change controller prompts or duplicate actions; deliberate keyboard input still works', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
  const echo = s.key('Enter');
  assert.equal(echo.defaultPrevented, true);
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad');
  assert.deepEqual(s.actions, ['confirm']);
  assert.equal(s.window.YTGamepadInput.recentSources.at(-1).source, 'keyboard-echo');
  assert.equal(s.window.YTGamepadInput.recentSources.at(-1).decision, 'ignored');
  s.tick(201); s.key('Enter');
  assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  assert.deepEqual(s.actions, ['confirm', 'confirm']);
});

test('search typing and editable fields immediately own keyboard input despite recent controller actions', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
  const enter = s.key('Enter', { target: { closest: () => ({}) } });
  s.documentListeners.keydown(enter);
  assert.equal(enter.defaultPrevented, false);
  assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  s.pad.buttons[0].pressed = false; s.tick(16); s.pad.buttons[0].pressed = true; s.tick(32);
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  const typed = s.key('K'); s.documentListeners.keydown(typed);
  assert.equal(typed.defaultPrevented, false);
  assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  assert.equal(JSON.stringify(s.window.YTGamepadInput.recentSources).includes('"K"'), false, 'source traces contain no typed text');
});

test('small mouse movements cannot chain across gesture windows and explicit mouse actions always take over', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
  const move = (x, timeStamp) => s.documentListeners.mousemove({ isTrusted: true, movementX: x, movementY: 0, clientX: 0, clientY: 0, timeStamp });
  for (let i = 0; i < 20; i++) move(2, 300 * i);
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad');
  move(22, 5710);
  assert.equal(s.window.YTGamepadInput.mode, 'mouse');
  assert.equal(s.window.YTGamepadInput.recentSources.at(-1).source, 'mouse-move');
  for (let i = 0; i < 40; i++) s.documentListeners.wheel({ isTrusted: true });
  assert.equal(s.window.YTGamepadInput.recentSources.length, 32);
  const snapshot = s.window.YTGamepadInput.recentSources; snapshot[0].source = 'changed';
  assert.notEqual(s.window.YTGamepadInput.recentSources[0].source, 'changed');
});

test('analog hysteresis filters threshold chatter and navigation resets require a neutral controller', () => {
  const s = setup(); s.pad.axes[0] = .36; s.tick(0);
  s.pad.axes[0] = .34; s.tick(20); s.pad.axes[0] = .36; s.tick(40);
  assert.deepEqual(s.actions, ['right']);
  s.documentListeners['yt-navigate-start'](); s.tick(500);
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad'); assert.equal(s.actions.length, 1);
  s.pad.axes[0] = .1; s.tick(516); s.pad.axes[0] = .36; s.tick(532);
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad'); assert.equal(s.actions.length, 2);
});

test('disconnect event releases immediately even before the polling snapshot updates', () => {
  const s = setup(); s.pad.axes[0] = .8; s.tick(0);
  s.listeners.gamepaddisconnected({ gamepad: { index: 0 } });
  assert.equal(s.window.YTGamepadInput.mode, 'mouse');
  s.tick(500);
  assert.deepEqual(s.actions, ['right']);
});

test('page shortcuts yield to search controls and resume after search closes', () => {
  for (const [pathname, layout] of [['/', 'browse'], ['/watch', 'watch']]) {
    const s = setup({ pathname });
    s.window.YTGamepadInput.configure({ shortcutLayouts: { [layout]: { A: 'm', B: 'c', R3: 'm' } } });
    s.tick(0);
    s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
    const press = (button, time) => {
      s.pad.buttons[button].pressed = true; s.tick(time);
      s.pad.buttons[button].pressed = false; s.tick(time + 16);
    };
    press(0, 16); press(1, 48); press(11, 80);
    assert.deepEqual(s.actions, ['confirm', 'back', 'keyboardCandidates']);
    s.window.YTGamepadMenu.opened = false; s.tick(112);
    press(0, 128); press(1, 160);
    assert.deepEqual(s.actions.slice(3), ['mute', 'captions']);
  }
});

test('search shortcuts and held deletion are scoped to the search keyboard', () => {
  const s = setup();
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  s.pad.buttons[10].pressed = true; s.tick(0);
  s.pad.buttons[10].pressed = false; s.pad.buttons[11].pressed = true; s.tick(16);
  s.pad.buttons[11].pressed = false; s.pad.buttons[2].pressed = true; s.tick(32);
  s.tick(180); s.tick(182); s.tick(262);
  assert.deepEqual(s.actions, ['keyboardSymbols', 'keyboardCandidates', 'playPause', 'playPause', 'playPause']);
  s.window.YTGamepadMenu.opened = false; s.tick(700);
  assert.equal(s.actions.length, 5);
  s.pad.buttons[2].pressed = false; s.tick(716);
  s.pad.buttons[10].pressed = true; s.pad.buttons[11].pressed = true; s.tick(732);
  assert.equal(s.actions.length, 5);
});

test('Shorts queue navigation keeps a held direction across in-place route events', () => {
  const s = setup({ pathname: '/watch' });
  s.tick(0); s.pad.buttons[13].pressed = true; s.tick(10);
  s.document.documentElement.dataset.ytgShortsSwitching = '';
  s.documentListeners['yt-navigate-start'](); s.tick(160);
  s.documentListeners['yt-navigate-finish'](); s.tick(240);
  assert.deepEqual(s.actions, ['down', 'down', 'down']);
  delete s.document.documentElement.dataset.ytgShortsSwitching;
  s.documentListeners['yt-navigate-start'](); s.tick(400);
  assert.equal(s.actions.length, 3, 'ordinary navigation still requires neutral');
});

test('only a Shorts queue move carries the held direction across a Shorts URL change', () => {
  const location = { pathname: '/shorts/first' };
  const s = setup(location);
  s.pad.buttons[13].pressed = true; s.tick(0);
  location.pathname = '/shorts/second';
  s.documentListeners['ytg-shorts-queue-move'](); s.tick(150);
  assert.deepEqual(s.actions, ['down', 'down']);
  location.pathname = '/shorts/third'; s.tick(230);
  assert.deepEqual(s.actions, ['down', 'down']);
});

test('custom bindings replace defaults and mapped search deletion repeats', () => {
  const s = setup();
  s.window.YTGamepadInput.configure({ bindings: { confirm: 2, playPause: 0, volumeUp: 8 } });
  s.tick(0);
  s.pad.buttons[2].pressed = true; s.tick(16);
  assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[2].pressed = false; s.tick(32);
  s.pad.buttons[8].pressed = true; s.tick(48);
  assert.deepEqual(s.actions, ['confirm', 'volumeUp']);
  s.pad.buttons[8].pressed = false; s.tick(64);
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  s.pad.buttons[0].pressed = true; s.tick(80); s.tick(430); s.tick(570);
  assert.deepEqual(s.actions.slice(2), ['playPause', 'playPause', 'playPause']);
});

test('changing bindings while a button is held waits for release', () => {
  const s = setup(); s.pad.buttons[0].pressed = true; s.tick(0);
  s.window.YTGamepadInput.configure({ bindings: { confirm: 1, back: 0 } });
  s.tick(16); assert.deepEqual(s.actions, ['confirm']);
  s.pad.buttons[0].pressed = false; s.tick(32);
  s.pad.buttons[0].pressed = true; s.tick(48);
  assert.deepEqual(s.actions, ['confirm', 'back']);
});


test('right-hand preset navigates with the right stick, repeats, and ignores the left stick', () => {
  const s = setup(); s.window.YTGamepadInput.configure({ rightHandMode: true }); s.tick(0);
  s.pad.axes = [.9, 0, .2, 0]; s.tick(16); assert.deepEqual(s.actions, []);
  s.pad.axes[2] = .8; s.tick(32); s.tick(382); s.tick(522);
  assert.deepEqual(s.actions, ['right', 'right', 'right']);
  s.pad.axes[2] = 0; s.pad.axes[3] = -.8; s.tick(540);
  assert.equal(s.actions.at(-1), 'up');
});

test('right-hand preset uses right-side basics and restores each custom layout when disabled', () => {
  const location = { pathname: '/' }, s = setup(location);
  const bindingLayouts = { browse: { confirm: 1, back: 0 }, watch: { confirm: 2, playPause: 0 } };
  s.window.YTGamepadInput.configure({ rightHandMode: true, bindingLayouts }); s.tick(0);
  let time = 16;
  for (const button of [0, 1, 2, 3, 5]) {
    s.pad.buttons[button].pressed = true; s.tick(time); time += 16;
    s.pad.buttons[button].pressed = false; s.tick(time); time += 16;
  }
  assert.deepEqual(s.actions, ['confirm', 'back', 'playPause', 'search', 'help']);
  s.window.YTGamepadInput.configure({ rightHandMode: false, bindingLayouts }); s.tick(time += 16);
  s.pad.buttons[1].pressed = true; s.tick(time += 16); assert.equal(s.actions.at(-1), 'confirm');
  location.pathname = '/watch'; s.tick(time += 16);
  s.pad.buttons[1].pressed = false; s.tick(time += 16);
  s.pad.buttons[2].pressed = true; s.tick(time += 16); assert.equal(s.actions.at(-1), 'confirm');
});

test('right stick must return to neutral after enabling, blur, and route changes', () => {
  const location = { pathname: '/' }, s = setup(location);
  s.pad.axes = [0, 0, .8, 0]; s.window.YTGamepadInput.configure({ rightHandMode: true }); s.tick(0);
  assert.deepEqual(s.actions, []);
  s.pad.axes[2] = 0; s.tick(16); s.pad.axes[2] = .8; s.tick(32);
  s.listeners.blur(); s.tick(500); assert.deepEqual(s.actions, ['right']);
  s.pad.axes[2] = 0; s.tick(516); s.pad.axes[2] = .8; s.tick(532);
  location.pathname = '/watch'; s.tick(1000); assert.deepEqual(s.actions, ['right', 'right']);
  s.pad.axes[2] = 0; s.tick(1016); s.pad.axes[2] = .8; s.tick(1032);
  assert.deepEqual(s.actions, ['right', 'right', 'right']);
});

test('the spare stick stays inactive without a scroll consumer and tolerates missing axes', () => {
  const s = setup(); s.pad.axes = [0, 0, .9, 0]; s.tick(0); assert.deepEqual(s.actions, []);
  s.window.YTGamepadInput.configure({ rightHandMode: true }); s.pad.axes = [0, 0]; s.tick(16);
  s.pad.buttons[13].pressed = true; s.tick(32); assert.deepEqual(s.actions, ['down']);
});

test('the spare stick scrolls proportionally without generating selection actions and stops at neutral', () => {
  const deltas = [], s = setup(undefined, undefined, undefined, delta => deltas.push(delta));
  s.pad.axes = [0, 0, 0, .2]; s.tick(0); assert.deepEqual(deltas, []);
  s.pad.axes[3] = .55; s.tick(16); s.tick(32);
  assert.equal(s.window.YTGamepadInput.mode, 'gamepad');
  assert.ok(deltas[0] > 0 && deltas[0] < 24);
  s.pad.axes[3] = 1; s.tick(48); assert.equal(deltas.at(-1), 24);
  s.pad.axes[0] = .8; s.tick(64); assert.deepEqual(s.actions, ['right']);
  s.pad.axes[0] = 0; s.pad.axes[3] = -.8; s.tick(80); assert.ok(deltas.at(-1) < 0);
  s.pad.axes[3] = .28; s.tick(96); assert.ok(deltas.at(-1) > 0, 'release hysteresis avoids threshold chatter');
  s.pad.axes[3] = .2; s.tick(112); assert.equal(deltas.at(-1), 0);
  const count = deltas.length; s.tick(128); assert.equal(deltas.length, count);
});

test('stick scrolling uses elapsed time and caps long frame gaps', () => {
  const distance = step => {
    let total = 0;
    const s = setup(undefined, undefined, undefined, delta => total += delta);
    s.tick(0); s.pad.axes = [0, 0, 0, 1]; s.tick(16);
    for (let time = 16 + step; time <= 976; time += step) s.tick(time);
    return total;
  };
  assert.equal(distance(16), distance(32));
  const deltas = [], s = setup(undefined, undefined, undefined, delta => deltas.push(delta));
  s.tick(0); s.pad.axes = [0, 0, 0, 1]; s.tick(16); s.tick(10000);
  assert.equal(deltas.at(-1), 75, 'a stalled frame cannot jump through the whole list');
});

test('scrolling yields to search and disabled adaptation, and right-hand mode swaps stick roles', () => {
  const deltas = []; let allowed = true;
  const s = setup(undefined, undefined, undefined, delta => deltas.push(delta), () => allowed);
  s.tick(0); s.pad.axes = [0, 0, 0, 1]; s.tick(16);
  allowed = false; s.tick(32); assert.equal(deltas.at(-1), 0);
  const count = deltas.length; s.tick(48); assert.equal(deltas.length, count);
  allowed = true; s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  s.tick(64); assert.equal(deltas.length, count);
  s.window.YTGamepadMenu.opened = false;
  s.pad.axes = [0, 0, 0, 0]; s.window.YTGamepadInput.configure({ rightHandMode: true }); s.tick(80);
  s.pad.axes[1] = 1; s.tick(96); assert.ok(deltas.at(-1) > 0); assert.deepEqual(s.actions, []);
  s.pad.axes[2] = -.8; s.tick(112); assert.deepEqual(s.actions, ['left']);
});

test('scroll interruption stops immediately and requires neutral after blur, routes and pointer takeover', () => {
  for (const interrupt of [s => s.listeners.blur(), s => s.documentListeners['yt-navigate-start'](),
    s => s.documentListeners.pointerdown({ isTrusted: true, pointerType: 'mouse' }),
    s => s.window.YTGamepadInput.configure({ enabled: false })]) {
    const deltas = [], s = setup(undefined, undefined, undefined, delta => deltas.push(delta));
    s.tick(0); s.pad.axes = [0, 0, 0, 1]; s.tick(16); interrupt(s);
    assert.equal(deltas.at(-1), 0);
    const count = deltas.length; s.tick(10000); assert.equal(deltas.length, count);
    s.pad.axes[3] = 0; s.window.YTGamepadInput.configure({ enabled: true }); s.tick(10016);
    s.pad.axes[3] = 1; s.tick(10032); assert.ok(deltas.at(-1) > 0);
    s.window.YTGamepadInput.destroy(); assert.equal(deltas.at(-1), 0);
  }
});

test('secondary scroll input is ignored and primary disconnect stops scrolling', () => {
  const deltas = [], s = setup(undefined, undefined, undefined, delta => deltas.push(delta));
  const other = { ...s.pad, index: 1, axes: [0, 0, 0, 0] };
  s.setPads([s.pad, other]); s.tick(0);
  other.axes[3] = 1; s.tick(16); assert.deepEqual(deltas, []);
  s.pad.axes[3] = 1; s.tick(32); assert.ok(deltas.at(-1) > 0);
  s.pad.connected = false; s.listeners.gamepaddisconnected({ gamepad: s.pad });
  assert.equal(deltas.at(-1), 0);
  const count = deltas.length; s.tick(48); assert.equal(deltas.length, count);
});

test('keyboard uses shared actions without a controller and never double fires repeated confirmation', () => {
  const s = setup(); s.setPads([]); s.tick(0);
  for (const key of ['ArrowRight', 'Enter', ' ', '/', 'F1', 'PageDown', 'Escape']) {
    assert.equal(s.key(key).defaultPrevented, true);
  }
  assert.deepEqual(s.actions, ['right', 'confirm', 'playPause', 'search', 'help', 'seekForward', 'back']);
  assert.equal(s.window.YTGamepadInput.mode, 'keyboard');
  s.key('Enter', { repeat: true }); s.key('ArrowRight', { repeat: true });
  assert.deepEqual(s.actions.slice(7), ['right']);
});

test('physical typing, IME, modified shortcuts and native widgets retain their keys', () => {
  const s = setup();
  for (const values of [{ isComposing: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true },
    { isTrusted: false }, { target: { isContentEditable: true } },
    { composedPath: () => [{ closest: () => ({}) }], target: { id: 'shadow-host' } }]) {
    assert.equal(s.key('ArrowLeft', values).defaultPrevented, false);
  }
  s.window.YTGamepadMenu = { opened: true, state: { view: 'search' } };
  assert.equal(s.key(' ').defaultPrevented, false);
  assert.equal(s.key('/').defaultPrevented, false);
  s.window.YTGamepadInput.configure({ enabled: false });
  assert.equal(s.key('Enter').defaultPrevented, false);
  assert.equal(s.key('Escape').defaultPrevented, false);
  assert.deepEqual(s.actions, []);
});

test('disconnect cancels controller holds but immediately permits keyboard takeover', () => {
  const s = setup({ pathname: '/watch' });
  s.pad.buttons[5].pressed = true; s.tick(0);
  s.setPads([]); s.tick(16);
  s.key('ArrowDown');
  assert.deepEqual(s.ends, [{ action: 'seekForward', cancelled: true }]);
  assert.deepEqual(s.actions, ['seekForward', 'down']);
});

test('right click returns only within a custom surface', () => {
  const s = setup();
  const event = id => ({ isTrusted: true, composedPath: () => [{ id }],
    preventDefault() {}, stopImmediatePropagation() {} });
  s.documentListeners.contextmenu(event('movie_player'));
  assert.deepEqual(s.actions, []);
  s.documentListeners.contextmenu(event('ytg-browse-root'));
  assert.deepEqual(s.actions, ['back']);
});
