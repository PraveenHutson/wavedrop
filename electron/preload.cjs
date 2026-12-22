const { ipcRenderer } = require('electron')

window.__WAVEDROP_NATIVE__ = true
window.__WAVEDROP_DESKTOP__ = true

const forward = (channel, domEvent) => {
  ipcRenderer.on(channel, (_event, payload) => {
    window.dispatchEvent(new CustomEvent(domEvent, { detail: payload }))
  })
}

forward('wavedrop:native-ready', 'wavedrop:native-ready')
forward('wavedrop:peers', 'wavedrop:peers')
forward('wavedrop:transfer', 'wavedrop:transfer')
forward('wavedrop:network', 'wavedrop:network')

window.WaveDropNative = {
  setState: (name, visibility, isReceiving, bringTogether) => {
    ipcRenderer.send('wavedrop:setState', { name, visibility, isReceiving, bringTogether })
  },
  sendToPeer: (peerId) => ipcRenderer.send('wavedrop:sendToPeer', peerId),
  cancelTransfer: () => ipcRenderer.send('wavedrop:cancelTransfer'),
  requestPermissions: () => {},
  openWifiPanel: () => ipcRenderer.send('wavedrop:openWifiPanel'),
  enableBluetooth: () => ipcRenderer.send('wavedrop:enableBluetooth'),
  rescanPeers: () => ipcRenderer.send('wavedrop:rescanPeers'),
  connectByLink: (linkOrIp) => ipcRenderer.sendSync('wavedrop:connectByLink', linkOrIp),
  getStatusJson: () => ipcRenderer.sendSync('wavedrop:getStatusJson'),
  refreshNetwork: () => ipcRenderer.send('wavedrop:refreshNetwork'),
  pickFiles: () => ipcRenderer.invoke('wavedrop:pickFiles'),
  stageDroppedFiles: (paths) => ipcRenderer.invoke('wavedrop:stageDroppedFiles', paths),
  openReceivedFolder: () => ipcRenderer.send('wavedrop:openReceivedFolder'),
}
