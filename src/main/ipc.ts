import { BrowserWindow, clipboard, ipcMain, shell } from 'electron'
import { IPC } from '../shared/ipc'
import type { Settings } from '../shared/types'
import { inspectConnections } from './services/inspect'
import type { Engine } from './services/engine'

export interface WindowHooks {
  openMain(): void
  openSettings(): void
  quit(): void
}

const LOCATION_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices'

export function registerIpc(engine: Engine, hooks: WindowHooks): void {
  ipcMain.handle(IPC.getState, () => engine.state)
  ipcMain.handle(IPC.scanNow, () => engine.scanNow())
  ipcMain.handle(IPC.speedTest, () => engine.runSpeedTest())
  ipcMain.handle(IPC.recordSpot, (_e, name: unknown) => void engine.recordSpot(String(name ?? '')))
  ipcMain.handle(IPC.deleteSpot, (_e, id: unknown) => engine.deleteSpot(String(id)))
  ipcMain.handle(IPC.scanDevices, () => engine.scanDevices())
  ipcMain.handle(IPC.renameDevice, (_e, mac: unknown, name: unknown) => engine.renameDevice(String(mac), String(name ?? '')))
  ipcMain.handle(IPC.forgetDevice, (_e, mac: unknown) => engine.forgetDevice(String(mac)))
  ipcMain.handle(IPC.connect, (_e, ssid: unknown, password: unknown, bssid: unknown) =>
    engine.connect(String(ssid ?? ''), typeof password === 'string' && password ? password : null, typeof bssid === 'string' ? bssid : null)
  )
  ipcMain.on(IPC.openWifiSettings, () => void shell.openExternal('x-apple.systempreferences:com.apple.wifi-settings-extension'))
  // Reveal only paths the last report found, never an arbitrary path from the page.
  let reported = new Set<string>()
  ipcMain.handle(IPC.inspectConnections, async () => {
    const selfPath = process.execPath.replace(/\/Contents\/MacOS\/[^/]+$/, '')
    const report = await inspectConnections(selfPath)
    reported = new Set([...report.processes.map((p) => p.path), ...report.startup.flatMap((s) => [s.file, s.program]), ...report.findings.map((f) => f.path)].filter((p): p is string => !!p))
    return report
  })
  ipcMain.on(IPC.revealInFinder, (_e, path: unknown) => {
    if (typeof path === 'string' && reported.has(path)) shell.showItemInFolder(path)
  })
  ipcMain.handle(IPC.setSettings, (_e, patch: unknown) => engine.setSettings((patch ?? {}) as Partial<Settings>))
  ipcMain.handle(IPC.requestLocation, () => engine.requestLocation())
  ipcMain.on(IPC.copy, (_e, text: unknown) => clipboard.writeText(String(text).slice(0, 200)))
  ipcMain.on(IPC.openMain, () => hooks.openMain())
  ipcMain.on(IPC.openSettings, () => hooks.openSettings())
  ipcMain.on(IPC.openLocationSettings, () => void shell.openExternal(LOCATION_SETTINGS))
  ipcMain.on(IPC.openRouterSettings, () => {
    // Use the engine's own gateway, never an address supplied by the page.
    const router = engine.state.net.router
    if (router && /^[\d.]+$|^[\da-fA-F:]+$/.test(router)) void shell.openExternal(router.includes(':') ? `http://[${router}]` : `http://${router}`)
  })
  ipcMain.on(IPC.activity, (_e, tab: unknown) => typeof tab === 'string' && engine.setActivity({ tab }))
  ipcMain.on(IPC.quit, () => hooks.quit())

  engine.on('state', (state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.isVisible()) win.webContents.send(IPC.state, state)
    }
  })
}
