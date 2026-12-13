import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, Notification, session, systemPreferences } from 'electron'
import { IPC } from '../shared/ipc'
import type { UiCommand } from '../shared/types'
import { registerIpc } from './ipc'
import { installAppMenu } from './menu'
import { AlertPolicy, type Alert } from './notifications/alerts'
import { Engine } from './services/engine'
import { HelperClient } from './services/helper'
import { MockSource, mockSystem } from './services/mock'
import * as system from './services/system'
import { MenuBar } from './tray/tray'

const PRELOAD = join(__dirname, '../preload/index.js')
let mainWindow: BrowserWindow | null = null
let quitting = false

function helperPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'Wi-Fi Radar Scanner.app') : join(app.getAppPath(), 'resources', 'bin', 'Wi-Fi Radar Scanner.app')
}

function createEngine(): Engine {
  const bin = helperPath()
  const mock = process.env.WIFI_RADAR_MOCK === '1' || process.platform !== 'darwin' || !existsSync(bin)
  const source = mock ? new MockSource() : new HelperClient(bin)
  return new Engine({
    source,
    system: source instanceof MockSource ? mockSystem() : system,
    dataDir: join(app.getPath('userData'), mock ? 'history-sample' : 'history')
  })
}

const accentKeys = new Map<number, string>()

/** Feeds the macOS accent colour into the --accent token, and keeps it current. */
async function applyAccent(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed() || process.platform !== 'darwin') return
  const hex = systemPreferences.getAccentColor().slice(0, 6)
  if (!/^[0-9a-f]{6}$/i.test(hex)) return
  const old = accentKeys.get(win.webContents.id)
  if (old) await win.webContents.removeInsertedCSS(old)
  accentKeys.set(win.webContents.id, await win.webContents.insertCSS(`:root{--accent:#${hex}}`))
}

function loadPage(win: BrowserWindow, page: 'index' | 'menubar'): void {
  win.webContents.on('did-finish-load', () => void applyAccent(win))
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(`${devUrl}/${page}.html`)
  else void win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

let onVisibility: (visible: boolean) => void = () => {}

function showMain(command?: UiCommand): BrowserWindow {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 900,
      minWidth: 760,
      minHeight: 600,
      title: 'Wi-Fi Radar',
      titleBarStyle: 'hiddenInset',
      backgroundColor: '#151a21',
      show: false,
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true }
    })
    mainWindow.once('ready-to-show', () => mainWindow?.show())
    const win = mainWindow
    const report = () => onVisibility(!win.isDestroyed() && win.isVisible() && !win.isMinimized())
    for (const ev of ['show', 'hide', 'minimize', 'restore'] as const) win.on(ev as 'show', report)
    // Closing hides the window; the app keeps running in the menu bar.
    mainWindow.on('close', (e) => {
      if (quitting) return
      e.preventDefault()
      mainWindow?.hide()
    })
    loadPage(mainWindow, 'index')
  } else {
    mainWindow.show()
    mainWindow.focus()
  }
  if (command) {
    const win = mainWindow
    const send = () => win.webContents.send(IPC.command, command)
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
    else send()
  }
  return mainWindow
}

void app.whenReady().then(() => {
  // Lets the renderer's geolocation call trigger the macOS Location prompt for this app.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'geolocation'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'geolocation')

  const engine = createEngine()
  const actions = {
    openMain: () => {
      menuBar.hide()
      showMain()
    },
    openSettings: () => {
      menuBar.hide()
      showMain('open-settings')
    },
    runSpeedTest: () => {
      showMain('show-speed')
      void engine.runSpeedTest()
    },
    scanNow: () => void engine.scanNow(),
    quit: () => app.quit()
  }
  const menuBar = new MenuBar((win) => loadPage(win, 'menubar'), PRELOAD, actions)
  installAppMenu(actions)
  registerIpc(engine, actions)

  const alerts = new AlertPolicy()
  const notify = (alert: Alert | null) => {
    if (!alert || !engine.state.settings.notifications || !Notification.isSupported()) return
    const n = new Notification({ title: alert.title, body: alert.body })
    n.on('click', () => showMain())
    n.show()
  }
  engine.on('app-event', (e) => notify(alerts.onEvent(e)))
  engine.on('state', (state) => {
    menuBar.update(state)
    notify(alerts.onConnection(state.connection, Date.now()))
  })
  onVisibility = (visible) => engine.setActivity({ visible })
  engine.start()
  const win = showMain()

  // Dev aid: WIFI_RADAR_SCREENSHOT=/path.png captures the window after it settles, then quits.
  const shot = process.env.WIFI_RADAR_SCREENSHOT
  if (shot) {
    const target = process.env.WIFI_RADAR_SCREENSHOT_PAGE === 'menubar' ? new BrowserWindow({ width: 340, height: 470, frame: false, backgroundColor: '#1b222b', webPreferences: { preload: PRELOAD, sandbox: true } }) : win
    if (target !== win) loadPage(target, 'menubar')
    const tab = process.env.WIFI_RADAR_SCREENSHOT_TAB
    if (tab) win.webContents.once('did-finish-load', () => void win.webContents.executeJavaScript(`setTimeout(() => document.getElementById(${JSON.stringify('tab-' + tab)})?.click(), 500)`))
    const js = process.env.WIFI_RADAR_SCREENSHOT_JS
    setTimeout(async () => {
      // Run right before the capture, and skip it if the script stalls, so redactions can't be missed.
      const ran = js ? await Promise.race([target.webContents.executeJavaScript(js).then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 5000))]) : true
      if (ran) writeFileSync(shot, (await target.webContents.capturePage()).toPNG())
      app.quit()
    }, Number(process.env.WIFI_RADAR_SCREENSHOT_DELAY ?? 7000))
  }

  systemPreferences.on('accent-color-changed', () => BrowserWindow.getAllWindows().forEach((w) => void applyAccent(w)))
  app.on('activate', () => showMain())
  app.on('before-quit', () => {
    quitting = true
    engine.stop()
    menuBar.destroy()
  })
})
