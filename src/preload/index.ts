import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import type { AppState, ConnectionsReport, Settings, UiCommand, WifiApi } from '../shared/types'

function listen<T>(channel: string, cb: (value: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, value: T) => cb(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: WifiApi = {
  getState: () => ipcRenderer.invoke(IPC.getState) as Promise<AppState>,
  onState: (cb) => listen<AppState>(IPC.state, cb),
  onCommand: (cb) => listen<UiCommand>(IPC.command, cb),
  scanNow: () => ipcRenderer.invoke(IPC.scanNow),
  runSpeedTest: () => ipcRenderer.invoke(IPC.speedTest),
  recordSpot: (name: string) => ipcRenderer.invoke(IPC.recordSpot, name),
  deleteSpot: (id: string) => ipcRenderer.invoke(IPC.deleteSpot, id),
  scanDevices: () => ipcRenderer.invoke(IPC.scanDevices),
  renameDevice: (mac: string, nickname: string) => ipcRenderer.invoke(IPC.renameDevice, mac, nickname),
  forgetDevice: (mac: string) => ipcRenderer.invoke(IPC.forgetDevice, mac),
  connect: (ssid: string, password?: string, bssid?: string) => ipcRenderer.invoke(IPC.connect, ssid, password, bssid),
  openWifiSettings: () => ipcRenderer.send(IPC.openWifiSettings),
  inspectConnections: () => ipcRenderer.invoke(IPC.inspectConnections) as Promise<ConnectionsReport>,
  revealInFinder: (path: string) => ipcRenderer.send(IPC.revealInFinder, path),
  setSettings: (patch: Partial<Settings>) => ipcRenderer.invoke(IPC.setSettings, patch),
  copy: (text: string) => ipcRenderer.send(IPC.copy, text),
  openMain: () => ipcRenderer.send(IPC.openMain),
  openSettings: () => ipcRenderer.send(IPC.openSettings),
  openLocationSettings: () => ipcRenderer.send(IPC.openLocationSettings),
  openRouterSettings: () => ipcRenderer.send(IPC.openRouterSettings),
  requestLocation: () => ipcRenderer.invoke(IPC.requestLocation),
  reportTab: (tab: string) => ipcRenderer.send(IPC.activity, tab),
  quit: () => ipcRenderer.send(IPC.quit)
}

contextBridge.exposeInMainWorld('wifi', api)
