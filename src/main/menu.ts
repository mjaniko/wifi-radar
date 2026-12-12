import { app, Menu } from 'electron'

export interface MenuActions {
  openMain(): void
  openSettings(): void
  runSpeedTest(): void
  scanNow(): void
}

export function installAppMenu(a: MenuActions): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: a.openSettings },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
        ]
      },
      { role: 'editMenu' },
      {
        label: 'Network',
        submenu: [
          { label: 'Open Wi-Fi Radar', accelerator: 'CmdOrCtrl+O', click: a.openMain },
          { label: 'Scan Now', accelerator: 'CmdOrCtrl+R', click: a.scanNow },
          { label: 'Run Speed Test', accelerator: 'CmdOrCtrl+T', click: a.runSpeedTest }
        ]
      },
      { role: 'windowMenu' }
    ])
  )
}
