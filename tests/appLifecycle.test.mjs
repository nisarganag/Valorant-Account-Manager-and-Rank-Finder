import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

let importNumber = 0;

async function loadApp(t, { ownsLock = true, autoReady = true, development = true, trayFails = false } = {}) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const previousEnvironment = process.env.NODE_ENV;
  const previousResources = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
  process.env.NODE_ENV = development ? 'development' : 'production';
  Object.defineProperty(process, 'resourcesPath', { configurable: true, value: root });
  t.after(() => {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousResources) Object.defineProperty(process, 'resourcesPath', previousResources);
    else delete process.resourcesPath;
  });

  const windows = [];
  const trays = [];
  const handlers = new Map();
  const app = new EventEmitter();
  let ready = false;
  let quitting = false;
  let resolveReady;
  const readyPromise = new Promise(resolve => { resolveReady = resolve; });
  app.isReady = () => ready;
  app.whenReady = t.mock.fn(() => readyPromise);
  app.requestSingleInstanceLock = t.mock.fn(() => ownsLock);
  app.getAppPath = () => root;
  app.quit = t.mock.fn(() => {
    if (quitting) return;
    quitting = true;
    app.emit('before-quit');
    for (const window of windows) if (!window.destroyed) window.close();
    app.emit('will-quit');
  });
  t.after(() => app.quit());

  class BrowserWindow extends EventEmitter {
    constructor() {
      super();
      assert.equal(ready, true, 'windows can only be created after app readiness');
      windows.push(this);
      this.destroyed = false;
      this.minimized = false;
      this.visible = false;
      this.webContents = { send: t.mock.fn(), openDevTools: t.mock.fn() };
      this.loadFile = t.mock.fn(async () => {});
      this.loadURL = t.mock.fn(async () => {});
      this.show = t.mock.fn(() => { this.visible = true; });
      this.hide = t.mock.fn(() => { this.visible = false; });
      this.focus = t.mock.fn();
      this.restore = t.mock.fn(() => { this.minimized = false; });
    }
    isDestroyed() { return this.destroyed; }
    isMinimized() { return this.minimized; }
    close() {
      const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      this.emit('close', event);
      if (!event.defaultPrevented) {
        this.destroyed = true;
        this.emit('closed');
        if (!quitting && windows.every(window => window.destroyed)) app.emit('window-all-closed');
      }
      return event;
    }
    static getAllWindows() { return windows.filter(window => !window.destroyed); }
  }

  class Tray extends EventEmitter {
    constructor() {
      super();
      if (trayFails) throw new Error('Tray unavailable');
      trays.push(this);
      this.destroyed = false;
      this.destroy = t.mock.fn(() => { this.destroyed = true; });
    }
    isDestroyed() { return this.destroyed; }
    setToolTip() {}
    setContextMenu(menu) { this.menu = menu; }
  }

  const autoUpdater = new EventEmitter();
  autoUpdater.checkForUpdatesAndNotify = t.mock.fn(async () => {});
  autoUpdater.quitAndInstall = t.mock.fn(() => app.quit());
  t.mock.module('electron', {
    namedExports: {
      app, BrowserWindow, Tray,
      ipcMain: { handle: (name, callback) => handlers.set(name, callback) },
      dialog: { showMessageBox: async () => ({ response: 1 }) },
      Menu: { buildFromTemplate: template => template },
      nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    },
  });
  t.mock.module('electron-updater', { defaultExport: { autoUpdater } });
  // Import the real entry point with mocked native APIs; no GUI, network, or vault writes occur.
  await import(`../electron/main.js?lifecycle-test=${++importNumber}`);

  const start = async (beforeStartup) => {
    ready = true;
    app.emit('ready');
    resolveReady();
    beforeStartup?.();
    await readyPromise;
  };
  if (autoReady) await start();
  return { app, windows, trays, handlers, autoUpdater, start };
}

test('secondary launches quit without creating a window, tray, or update check', async t => {
  const { app, windows, trays, autoUpdater } = await loadApp(t, { ownsLock: false });
  assert.equal(app.requestSingleInstanceLock.mock.callCount(), 1);
  assert.equal(app.quit.mock.callCount(), 1);
  assert.equal(app.whenReady.mock.callCount(), 0);
  assert.equal(windows.length, 0);
  assert.equal(trays.length, 0);
  assert.equal(autoUpdater.checkForUpdatesAndNotify.mock.callCount(), 0);
});

test('closing to the tray and relaunching repeatedly preserves one window and session', async t => {
  const { app, windows, trays } = await loadApp(t);
  const window = windows[0];
  window.emit('ready-to-show');
  window.sessionMarker = { authenticated: true };
  for (let launch = 0; launch < 5; launch++) {
    assert.equal(window.close().defaultPrevented, true);
    assert.equal(window.visible, false);
    app.emit('second-instance');
    assert.equal(window.visible, true);
    assert.equal(window.destroyed, false);
    assert.deepEqual(window.sessionMarker, { authenticated: true });
  }
  assert.equal(windows.length, 1);
  assert.equal(trays.length, 1);
  assert.equal(window.loadURL.mock.callCount(), 1);
  assert.ok(window.focus.mock.callCount() >= 5);
  assert.equal(app.quit.mock.callCount(), 0);
});

test('relaunch, tray actions, and activation restore and focus a minimized window', async t => {
  const { app, windows, trays } = await loadApp(t);
  const window = windows[0];
  for (const restore of [
    () => app.emit('second-instance'),
    () => trays[0].emit('double-click'),
    () => trays[0].menu.find(item => item.label === 'Show App').click(),
    () => app.emit('activate'),
  ]) {
    window.minimized = true;
    window.visible = false;
    restore();
    assert.equal(window.minimized, false);
    assert.equal(window.visible, true);
  }
  assert.equal(window.restore.mock.callCount(), 4);
  assert.equal(window.focus.mock.callCount(), 4);
  assert.equal(windows.length, 1);
  assert.equal(trays.length, 1);
});

test('relaunching during startup creates only one window and tray', async t => {
  const { app, windows, trays, start } = await loadApp(t, { autoReady: false });
  app.emit('second-instance');
  assert.equal(windows.length, 0);
  await start(() => app.emit('second-instance'));
  assert.equal(windows.length, 1);
  assert.equal(trays.length, 1);
});

test('tray Quit destroys the icon, closes the window, and prevents reopening during exit', async t => {
  const { app, windows, trays } = await loadApp(t);
  const window = windows[0];
  window.close();
  trays[0].menu.find(item => item.label === 'Quit').click();
  assert.equal(app.quit.mock.callCount(), 1);
  assert.equal(window.destroyed, true);
  assert.equal(window.hide.mock.callCount(), 1);
  assert.equal(trays[0].destroy.mock.callCount(), 1);
  app.emit('before-quit');
  app.emit('second-instance');
  assert.equal(trays[0].destroy.mock.callCount(), 1);
  assert.equal(windows.length, 1);
});

test('only the ready primary instance runs the delayed update check', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { windows, autoUpdater } = await loadApp(t, { development: false });
  assert.equal(autoUpdater.checkForUpdatesAndNotify.mock.callCount(), 0);
  assert.equal(autoUpdater.autoDownload, false);
  windows[0].emit('ready-to-show');
  t.mock.timers.tick(3000);
  assert.equal(autoUpdater.checkForUpdatesAndNotify.mock.callCount(), 1);
});

test('update installation exits cleanly and cancels pending update checks', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { windows, trays, handlers, autoUpdater } = await loadApp(t, { development: false });
  windows[0].emit('ready-to-show');
  assert.deepEqual(await handlers.get('install-update')(), { success: true });
  t.mock.timers.tick(3000);
  assert.equal(windows[0].destroyed, true);
  assert.equal(trays[0].destroyed, true);
  assert.equal(autoUpdater.checkForUpdatesAndNotify.mock.callCount(), 0);
});
