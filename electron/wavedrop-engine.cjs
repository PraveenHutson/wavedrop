const dgram = require('dgram')
const net = require('net')
const os = require('os')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { EventEmitter } = require('events')

const DISCOVERY_PORT = 45454
const TRANSFER_PORT = 45455
const PEER_TTL_MS = 8500

function getMimeFromName(fileName) {
  const ext = path.extname(fileName).toLowerCase()
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.heic': 'image/heic',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.webm': 'video/webm',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.txt': 'text/plain',
  }
  return map[ext] || 'application/octet-stream'
}

function encodeWriteUTF(str) {
  const body = Buffer.from(str, 'utf8')
  const buf = Buffer.allocUnsafe(2 + body.length)
  buf.writeUInt16BE(body.length, 0)
  body.copy(buf, 2)
  return buf
}

function sanitizeFileName(name) {
  return String(name || 'WaveDrop_file').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'WaveDrop_file'
}

class WaveDropDesktopEngine extends EventEmitter {
  constructor() {
    super()
    this.deviceId = 'wd-win-' + crypto.randomBytes(4).toString('hex')
    this.deviceName = os.hostname() || 'Windows PC'
    this.visibility = 'everyone'
    this.isReceivingScreen = true
    this.bringTogether = true
    this.peers = new Map()
    this.stagedPaths = []
    this.udpSocket = null
    this.tcpServer = null
    this.activeSocket = null
    this.cancelRequested = false
    this.running = false
    this.beaconTimer = null
    this.lastSubnetScanMs = 0
  }

  getLocalIpv4() {
    const ifaces = os.networkInterfaces()
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          return info.address
        }
      }
    }
    return ''
  }

  getBroadcastAddresses() {
    const set = new Set(['255.255.255.255'])
    const ifaces = os.networkInterfaces()
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue
      for (const info of entries) {
        if (info.family !== 'IPv4' || info.internal || !info.netmask) continue
        const ipParts = info.address.split('.').map(Number)
        const maskParts = info.netmask.split('.').map(Number)
        const bcast = ipParts.map((p, i) => (p | (~maskParts[i] & 255))).join('.')
        set.add(bcast)
      }
    }
    return [...set]
  }

  shouldAdvertise() {
    return this.running && this.isReceivingScreen && this.visibility !== 'off'
  }

  buildConnectUrl() {
    const ip = this.getLocalIpv4()
    if (!ip) return ''
    return `wavedrop://connect?ip=${ip}&port=${TRANSFER_PORT}&name=${encodeURIComponent(this.deviceName)}`
  }

  getStatus() {
    const ip = this.getLocalIpv4()
    return {
      wifiIp: ip,
      wifiEnabled: Boolean(ip),
      wifiReady: Boolean(ip),
      btEnabled: false,
      mdnsActive: Boolean(this.udpSocket),
      bleActive: false,
      serverReady: Boolean(this.tcpServer),
      hasNfc: false,
      nfcEnabled: false,
      bringTogether: this.bringTogether,
      modelName: os.hostname() || 'Windows PC',
      connectUrl: this.buildConnectUrl(),
    }
  }

  start() {
    if (this.running) return
    this.running = true
    this.startUdp()
    this.startTcpServer()
    this.emit('network', this.getStatus())
  }

  stop() {
    this.running = false
    if (this.beaconTimer) {
      clearInterval(this.beaconTimer)
      this.beaconTimer = null
    }
    try { this.udpSocket?.close() } catch {}
    try { this.tcpServer?.close() } catch {}
    try { this.activeSocket?.destroy() } catch {}
    this.udpSocket = null
    this.tcpServer = null
  }

  updateState(name, visibility, isReceiving, bringTogether) {
    if (name && name.trim()) this.deviceName = name.trim()
    if (visibility) this.visibility = visibility
    this.isReceivingScreen = Boolean(isReceiving)
    this.bringTogether = Boolean(bringTogether)
    if (this.running) {
      if (this.shouldAdvertise()) this.sendBeacon()
      else if (this.visibility !== 'off') this.sendProbe()
      this.emit('network', this.getStatus())
    }
  }

  rescan() {
    if (!this.running) this.start()
    this.sendProbe()
    if (this.shouldAdvertise()) this.sendBeacon()
    this.scanSubnet()
    this.emitPeers()
    this.emit('network', this.getStatus())
  }

  setStagedPaths(paths) {
    this.stagedPaths = (paths || []).filter((p) => {
      try { return fs.statSync(p).isFile() } catch { return false }
    })
  }

  addPeerFromLinkOrIp(raw) {
    if (!raw || !raw.trim()) return ''
    const input = raw.trim()
    let ip = ''
    let port = TRANSFER_PORT
    let name = 'Direct Device'

    try {
      if (input.startsWith('wavedrop://')) {
        const u = new URL(input)
        ip = (u.searchParams.get('ip') || '').trim()
        port = Number(u.searchParams.get('port') || TRANSFER_PORT)
        name = (u.searchParams.get('name') || ip || 'Direct Device').trim()
      } else {
        const parts = input.split(':')
        ip = parts[0].trim()
        if (parts[1]) port = Number(parts[1].trim())
        name = ip
      }
    } catch {
      return ''
    }

    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ''
    const id = `qr-${ip}`
    this.peers.set(id, {
      id,
      name,
      os: 'Android',
      ip,
      port: port || TRANSFER_PORT,
      route: 'QR · Direct',
      pinned: true,
      lastSeenMs: Date.now(),
    })
    this.emitPeers()
    return id
  }

  startUdp() {
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true })
      this.udpSocket = sock
      sock.on('error', () => {})
      sock.on('message', (msg, rinfo) => {
        try {
          const obj = JSON.parse(msg.toString('utf8'))
          const id = obj.id || ''
          if (!id || id === this.deviceId) return

          if (obj.type === 'probe') {
            if (this.shouldAdvertise()) {
              const reply = Buffer.from(
                JSON.stringify({
                  type: 'beacon',
                  id: this.deviceId,
                  name: this.deviceName,
                  os: 'Windows',
                  port: TRANSFER_PORT,
                  ready: true,
                }),
                'utf8'
              )
              sock.send(reply, 0, reply.length, DISCOVERY_PORT, rinfo.address)
            }
            return
          }

          if (!obj.ready) {
            if (this.peers.delete(id)) this.emitPeers()
            return
          }

          const existing = this.peers.get(id)
          const changed =
            !existing ||
            existing.name !== obj.name ||
            existing.ip !== rinfo.address
          this.peers.set(id, {
            id,
            name: obj.name || 'WaveDrop Device',
            os: obj.os || 'Android',
            ip: rinfo.address,
            port: obj.port || TRANSFER_PORT,
            route: 'Wi-Fi · Ready',
            pinned: false,
            lastSeenMs: Date.now(),
          })
          if (changed) this.emitPeers()
        } catch {}
      })

      sock.bind(DISCOVERY_PORT, () => {
        try { sock.setBroadcast(true) } catch {}
        this.sendProbe()
      })

      this.beaconTimer = setInterval(() => {
        if (!this.running) return
        if (this.shouldAdvertise()) this.sendBeacon()
        else if (this.visibility !== 'off') this.sendProbe()
        this.prunePeers()
      }, 2000)
    } catch {}
  }

  sendBeacon() {
    this.broadcastObj({
      type: 'beacon',
      id: this.deviceId,
      name: this.deviceName,
      os: 'Windows',
      port: TRANSFER_PORT,
      ready: this.shouldAdvertise(),
    })
  }

  sendProbe() {
    this.broadcastObj({
      type: 'probe',
      id: this.deviceId,
    })
  }

  broadcastObj(obj) {
    if (!this.udpSocket) return
    const buf = Buffer.from(JSON.stringify(obj), 'utf8')
    for (const addr of this.getBroadcastAddresses()) {
      try {
        this.udpSocket.send(buf, 0, buf.length, DISCOVERY_PORT, addr)
      } catch {}
    }
  }

  prunePeers() {
    const now = Date.now()
    let removed = false
    for (const [id, p] of this.peers.entries()) {
      if (!p.pinned && now - p.lastSeenMs > PEER_TTL_MS) {
        this.peers.delete(id)
        removed = true
      }
    }
    if (removed) this.emitPeers()
  }

  scanSubnet() {
    const now = Date.now()
    if (now - this.lastSubnetScanMs < 12000) return
    this.lastSubnetScanMs = now
    const myIp = this.getLocalIpv4()
    if (!myIp) return
    const parts = myIp.split('.')
    if (parts.length !== 4) return
    const prefix = `${parts[0]}.${parts[1]}.${parts[2]}.`

    const queue = []
    for (let i = 1; i <= 254; i++) {
      const target = prefix + i
      if (target !== myIp) queue.push(target)
    }

    const workers = Array.from({ length: 12 }, async () => {
      while (queue.length > 0 && this.running) {
        const ip = queue.shift()
        if (ip) await this.probeTcpPeer(ip)
      }
    })
    Promise.all(workers).catch(() => {})
  }

  probeTcpPeer(targetIp) {
    return new Promise((resolve) => {
      const socket = new net.Socket()
      let buffer = Buffer.alloc(0)
      socket.setTimeout(320)
      socket.once('error', () => { socket.destroy(); resolve() })
      socket.once('timeout', () => { socket.destroy(); resolve() })
      socket.connect(TRANSFER_PORT, targetIp, () => {
        socket.write(
          encodeWriteUTF(
            JSON.stringify({
              type: 'hello',
              id: this.deviceId,
              name: this.deviceName,
              os: 'Windows',
              ready: this.shouldAdvertise(),
            })
          )
        )
      })
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk])
        if (buffer.length >= 2) {
          const len = buffer.readUInt16BE(0)
          if (buffer.length >= 2 + len) {
            try {
              const resp = JSON.parse(buffer.subarray(2, 2 + len).toString('utf8'))
              if (resp.id && resp.id !== this.deviceId && resp.ready) {
                const existing = this.peers.get(resp.id)
                const changed = !existing || existing.name !== resp.name || existing.ip !== targetIp
                this.peers.set(resp.id, {
                  id: resp.id,
                  name: resp.name || 'WaveDrop Device',
                  os: resp.os || 'Android',
                  ip: targetIp,
                  port: resp.port || TRANSFER_PORT,
                  route: 'Wi-Fi · Ready',
                  pinned: false,
                  lastSeenMs: Date.now(),
                })
                if (changed) this.emitPeers()
              }
            } catch {}
            socket.destroy()
            resolve()
          }
        }
      })
    })
  }

  startTcpServer() {
    try {
      const server = net.createServer((socket) => this.handleIncomingConnection(socket))
      server.on('error', () => {})
      server.listen(TRANSFER_PORT, '0.0.0.0', () => {
        this.emit('network', this.getStatus())
      })
      this.tcpServer = server
    } catch {}
  }

  getDestinationPath(fileName, mime) {
    const home = os.homedir()
    let sub = 'Downloads'
    if (mime.startsWith('image/')) sub = 'Pictures'
    else if (mime.startsWith('video/')) sub = 'Videos'
    const dir = path.join(home, sub, 'WaveDrop')
    fs.mkdirSync(dir, { recursive: true })
    let dest = path.join(dir, sanitizeFileName(fileName))
    if (fs.existsSync(dest)) {
      const ext = path.extname(dest)
      const base = path.basename(dest, ext)
      dest = path.join(dir, `${base}_${Date.now()}${ext}`)
    }
    return dest
  }

  handleIncomingConnection(socket) {
    this.cancelRequested = false
    this.activeSocket = socket
    let buf = Buffer.alloc(0)
    let header = null
    let fileIdx = 0
    let fileBytesRemaining = 0
    let currentStream = null
    let currentDest = ''
    let receivedTotal = 0
    let firstThumb = null

    const finishError = (msg) => {
      try { currentStream?.close() } catch {}
      socket.destroy()
      this.emit('transfer', {
        direction: 'receiving',
        phase: 'error',
        peerName: header?.senderName || 'Nearby Device',
        peerOs: header?.senderOs || 'Android',
        route: 'Wi-Fi · Direct',
        itemCount: header?.files?.length || 0,
        progress: 0,
        error: msg,
      })
    }

    const openNextFile = () => {
      while (fileIdx < header.files.length) {
        const meta = header.files[fileIdx]
        const mime = meta.mime || getMimeFromName(meta.name)
        currentDest = this.getDestinationPath(meta.name, mime)
        fileBytesRemaining = Number(meta.size || 0)
        if (fileBytesRemaining === 0) {
          fs.writeFileSync(currentDest, Buffer.alloc(0))
          fileIdx++
          continue
        }
        currentStream = fs.createWriteStream(currentDest)
        return true
      }
      return false
    }

    socket.on('error', () => {
      if (header) finishError('Connection closed')
    })

    socket.on('data', (chunk) => {
      if (this.cancelRequested) {
        finishError('Transfer cancelled')
        return
      }
      buf = Buffer.concat([buf, chunk])

      // 1. Parse 2-byte UTF header first
      if (!header) {
        if (buf.length < 2) return
        const len = buf.readUInt16BE(0)
        if (buf.length < 2 + len) return
        try {
          header = JSON.parse(buf.subarray(2, 2 + len).toString('utf8'))
        } catch {
          socket.destroy()
          return
        }
        buf = buf.subarray(2 + len)

        if (header.type === 'hello') {
          socket.write(
            encodeWriteUTF(
              JSON.stringify({
                id: this.deviceId,
                name: this.deviceName,
                os: 'Windows',
                port: TRANSFER_PORT,
                ready: this.shouldAdvertise(),
              })
            )
          )
          const callerIp = socket.remoteAddress ? socket.remoteAddress.replace('::ffff:', '') : ''
          if (header.id && header.id !== this.deviceId && callerIp && header.ready) {
            this.peers.set(header.id, {
              id: header.id,
              name: header.name || 'WaveDrop Device',
              os: header.os || 'Android',
              ip: callerIp,
              port: TRANSFER_PORT,
              route: 'Wi-Fi · Ready',
              pinned: false,
              lastSeenMs: Date.now(),
            })
            this.emitPeers()
          }
          socket.end()
          return
        }

        const count = header.files?.length || 0
        this.emit('transfer', {
          direction: 'receiving',
          phase: 'connecting',
          peerName: header.senderName || 'Nearby Device',
          peerOs: header.senderOs || 'Android',
          route: 'Wi-Fi · Direct',
          itemCount: count,
          progress: 3,
        })
        if (!openNextFile()) {
          socket.write(encodeWriteUTF('{"ok":true}'))
          socket.end()
          return
        }
      }

      // 2. Stream raw binary file bytes
      while (buf.length > 0 && currentStream) {
        const take = Math.min(buf.length, fileBytesRemaining)
        const slice = buf.subarray(0, take)
        buf = buf.subarray(take)
        currentStream.write(slice)
        fileBytesRemaining -= take
        receivedTotal += take

        const total = Math.max(1, Number(header.totalBytes || 1))
        const pct = Math.min(99, Math.round((receivedTotal * 100) / total))
        this.emit('transfer', {
          direction: 'receiving',
          phase: 'transferring',
          peerName: header.senderName || 'Nearby Device',
          peerOs: header.senderOs || 'Android',
          route: 'Wi-Fi · Direct',
          itemCount: header.files.length,
          progress: pct,
          dataUrl: firstThumb || undefined,
        })

        if (fileBytesRemaining === 0) {
          currentStream.end()
          const completedPath = currentDest
          const mime = header.files[fileIdx]?.mime || getMimeFromName(completedPath)
          if (!firstThumb && mime.startsWith('image/')) {
            try {
              const raw = fs.readFileSync(completedPath)
              if (raw.length < 15 * 1024 * 1024) {
                firstThumb = `data:${mime};base64,${raw.toString('base64')}`
              }
            } catch {}
          }
          currentStream = null
          fileIdx++
          if (!openNextFile()) {
            socket.write(encodeWriteUTF('{"ok":true}'))
            socket.end()
            this.emit('transfer', {
              direction: 'receiving',
              phase: 'complete',
              peerName: header.senderName || 'Nearby Device',
              peerOs: header.senderOs || 'Android',
              route: 'Wi-Fi · Direct',
              itemCount: header.files.length,
              progress: 100,
              dataUrl: firstThumb || undefined,
            })
            return
          }
        }
      }
    })
  }

  sendToPeer(peerId) {
    const peer = this.peers.get(peerId)
    if (!peer || !peer.ip) {
      this.emit('transfer', {
        direction: 'sending',
        phase: 'error',
        peerName: peer?.name || 'Device',
        peerOs: peer?.os || 'Android',
        route: 'Wi-Fi',
        itemCount: 0,
        progress: 0,
        error: 'Device not reachable on Wi-Fi',
      })
      return
    }
    if (this.stagedPaths.length === 0) {
      this.emit('transfer', {
        direction: 'sending',
        phase: 'error',
        peerName: peer.name,
        peerOs: peer.os,
        route: 'Wi-Fi',
        itemCount: 0,
        progress: 0,
        error: 'Pick photos or videos on your computer first',
      })
      return
    }

    const files = this.stagedPaths.map((fp) => {
      const stat = fs.statSync(fp)
      const name = path.basename(fp)
      return {
        path: fp,
        name,
        size: stat.size,
        mime: getMimeFromName(name),
      }
    })
    const totalBytes = Math.max(1, files.reduce((s, f) => s + f.size, 0))

    this.cancelRequested = false
    this.emit('transfer', {
      direction: 'sending',
      phase: 'connecting',
      peerName: peer.name,
      peerOs: peer.os,
      route: 'Wi-Fi · Direct',
      itemCount: files.length,
      progress: 2,
    })

    const socket = new net.Socket()
    this.activeSocket = socket
    socket.setTimeout(30000)

    let ackBuf = Buffer.alloc(0)
    socket.on('error', () => {
      this.emit('transfer', {
        direction: 'sending',
        phase: 'error',
        peerName: peer.name,
        peerOs: peer.os,
        route: 'Wi-Fi · Direct',
        itemCount: files.length,
        progress: 0,
        error: this.cancelRequested ? 'Transfer cancelled' : `Couldn't reach ${peer.name}`,
      })
    })

    socket.on('data', (chunk) => {
      ackBuf = Buffer.concat([ackBuf, chunk])
      if (ackBuf.length >= 2) {
        socket.end()
        this.emit('transfer', {
          direction: 'sending',
          phase: 'complete',
          peerName: peer.name,
          peerOs: peer.os,
          route: 'Wi-Fi · Direct',
          itemCount: files.length,
          progress: 100,
        })
      }
    })

    socket.connect(peer.port || TRANSFER_PORT, peer.ip, async () => {
      try {
        const header = {
          senderName: this.deviceName,
          senderOs: 'Windows',
          totalBytes,
          files: files.map(({ name, size, mime }) => ({ name, size, mime })),
        }
        socket.write(encodeWriteUTF(JSON.stringify(header)))

        let sent = 0
        for (const f of files) {
          await new Promise((resolve, reject) => {
            const rs = fs.createReadStream(f.path, { highWaterMark: 64 * 1024 })
            rs.on('data', (chunk) => {
              if (this.cancelRequested) {
                rs.destroy()
                reject(new Error('Cancelled'))
                return
              }
              const ok = socket.write(chunk)
              sent += chunk.length
              const pct = Math.min(99, Math.round((sent * 100) / totalBytes))
              this.emit('transfer', {
                direction: 'sending',
                phase: 'transferring',
                peerName: peer.name,
                peerOs: peer.os,
                route: 'Wi-Fi · Direct',
                itemCount: files.length,
                progress: pct,
              })
              if (!ok) {
                rs.pause()
                socket.once('drain', () => rs.resume())
              }
            })
            rs.on('end', resolve)
            rs.on('error', reject)
          })
        }
      } catch {
        socket.destroy()
      }
    })
  }

  cancelTransfer() {
    this.cancelRequested = true
    try { this.activeSocket?.destroy() } catch {}
  }

  emitPeers() {
    const arr = [...this.peers.values()].map((p) => ({
      id: p.id,
      name: p.name,
      os: p.os,
      ip: p.ip,
      route: p.route,
      trusted: p.pinned,
    }))
    this.emit('peers', arr)
  }
}

module.exports = { WaveDropDesktopEngine, getMimeFromName }
