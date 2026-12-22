const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const { WaveDropDesktopEngine, getMimeFromName } = require('./wavedrop-engine.cjs')

let mainWindow = null
const engine = new WaveDropDesktopEngine()

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 820,
    minWidth: 380,
    minHeight: 620,
    title: 'WaveDrop',
    backgroundColor: '#f4f7fc',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: false,
      nodeIntegration: false,
    },
  })

  const distHtml = path.join(__dirname, '..', 'dist', 'index.html')
  mainWindow.loadFile(distHtml)

  mainWindow.webContents.on('did-finish-load', () => {
    const status = engine.getStatus()
    mainWindow?.webContents.send('wavedrop:native-ready', status)
    engine.emitPeers()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function buildSelectedFileItems(filePaths) {
  engine.setStagedPaths(filePaths)
  return filePaths.slice(0, 25).map((fp) => {
    const stat = fs.statSync(fp)
    const name = path.basename(fp)
    const mime = getMimeFromName(name)
    let dataUrl
    if (mime.startsWith('image/') && stat.size < 12 * 1024 * 1024) {
      try {
        dataUrl = `data:${mime};base64,${fs.readFileSync(fp).toString('base64')}`
      } catch {}
    }
    return {
      name,
      sizeMb: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
      dataUrl,
    }
  })
}

app.whenReady().then(() => {
  createWindow()
  engine.start()

  engine.on('peers', (list) => {
    mainWindow?.webContents.send('wavedrop:peers', list)
  })
  engine.on('transfer', (ev) => {
    mainWindow?.webContents.send('wavedrop:transfer', ev)
  })
  engine.on('network', (st) => {
    mainWindow?.webContents.send('wavedrop:network', st)
  })

  ipcMain.on('wavedrop:setState', (_e, { name, visibility, isReceiving, bringTogether }) => {
    engine.updateState(name, visibility, isReceiving, bringTogether)
  })
  ipcMain.on('wavedrop:sendToPeer', (_e, peerId) => engine.sendToPeer(peerId))
  ipcMain.on('wavedrop:cancelTransfer', () => engine.cancelTransfer())
  ipcMain.on('wavedrop:rescanPeers', () => engine.rescan())
  ipcMain.on('wavedrop:refreshNetwork', () => mainWindow?.webContents.send('wavedrop:network', engine.getStatus()))
  ipcMain.on('wavedrop:openWifiPanel', () => shell.openExternal('ms-settings:network-wifi'))
  ipcMain.on('wavedrop:enableBluetooth', () => shell.openExternal('ms-settings:bluetooth'))
  ipcMain.on('wavedrop:openReceivedFolder', () => {
    const picDir = path.join(require('os').homedir(), 'Pictures', 'WaveDrop')
    fs.mkdirSync(picDir, { recursive: true })
    shell.openPath(picDir)
  })

  ipcMain.on('wavedrop:getStatusJson', (event) => {
    event.returnValue = JSON.stringify(engine.getStatus())
  })
  ipcMain.on('wavedrop:connectByLink', (event, raw) => {
    event.returnValue = engine.addPeerFromLinkOrIp(raw)
  })

  ipcMain.handle('wavedrop:pickFiles', async () => {
    if (!mainWindow) return []
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select photos, videos, or files to send',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Photos & Videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'mp4', 'mov', 'mkv', 'webm'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    })
    if (res.canceled || res.filePaths.length === 0) return []
    return buildSelectedFileItems(res.filePaths)
  })

  ipcMain.handle('wavedrop:stageDroppedFiles', (_e, filePaths) => {
    return buildSelectedFileItems(filePaths || [])
  })
})

app.on('window-all-closed', () => {
  engine.stop()
  app.quit()
})
