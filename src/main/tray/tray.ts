import { join } from 'node:path'
import { app, BrowserWindow, Menu, nativeImage, screen, Tray } from 'electron'
import type { AppState } from '../../shared/types'

const WIDTH = 340
const HEIGHT = 470

function iconPath(): string {
  const base = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
  return join(base, 'icons', 'trayTemplate.png')
}

function rate(bps: number): string {
  if (bps < 1e6) return `${Math.round(bps / 1000)} KB/s`
  return `${(bps / 1e6).toFixed(1)} MB/s`
}

export interface TrayActions {
  openMain(): void
  openSettings(): void
  runSpeedTest(): void
  quit(): void
}

/** Menu bar icon with live download speed; click opens the popover, right-click a menu. */
export class MenuBar {
  private readonly tray: Tray
  private popover: BrowserWindow | null = null
  private lastTitle = ''

  constructor(
    private readonly load: (win: BrowserWindow) => void,
    private readonly preload: string,
    actions: TrayActions
  ) {
    const icon = nativeImage.createFromPath(iconPath())
    icon.setTemplateImage(true)
    this.tray = new Tray(icon)
    this.tray.setToolTip('Wi-Fi Radar')
    this.tray.on('click', () => this.toggle())
    this.tray.on('right-click', () =>
      this.tray.popUpContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open Wi-Fi Radar', click: actions.openMain },
          { label: 'Run speed test', click: actions.runSpeedTest },
          { label: 'Settings…', click: actions.openSettings },
          { type: 'separator' },
          { label: 'Quit', click: actions.quit }
        ])
      )
    )
  }

  update(state: AppState): void {
    const title = state.connection ? `↓ ${rate(state.throughput.rxBps)}` : ''
    if (title !== this.lastTitle) {
      this.tray.setTitle(title, { fontType: 'monospacedDigit' })
      this.lastTitle = title
    }
  }

  hide(): void {
    this.popover?.hide()
  }

  destroy(): void {
    this.popover?.destroy()
    this.tray.destroy()
  }

  private toggle(): void {
    if (this.popover?.isVisible()) {
      this.popover.hide()
      return
    }
    const win = this.popover ?? this.create()
    const b = this.tray.getBounds()
    const area = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea
    const x = Math.round(Math.min(Math.max(b.x + b.width / 2 - WIDTH / 2, area.x + 8), area.x + area.width - WIDTH - 8))
    win.setPosition(x, Math.round(b.y + b.height + 4))
    win.show()
    win.focus()
  }

  private create(): BrowserWindow {
    const win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: '#1b222b',
      roundedCorners: true,
      webPreferences: { preload: this.preload, contextIsolation: true, sandbox: true }
    })
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.on('blur', () => win.hide())
    this.load(win)
    this.popover = win
    return win
  }
}
