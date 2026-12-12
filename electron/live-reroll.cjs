const path = require('node:path')
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron')
const { createService } = require('./maanikke.cjs')

function register({ window, project, cacheRoot, requireSender }) {
  const web = window.webContents
  let shortcut, session, revision = 0
  const notify = data => {
    if (!web.isDestroyed()) web.send('reroll:state', { ...data, revision, running: !!session })
  }

  function stop(message = '已停止捕获') {
    const current = session
    if (!current) return
    session = null
    revision++
    clearTimeout(current.timer)
    current.overlay.destroy()
    void current.service.stop()
    notify({ message })
  }

  function paint(current, message, comparison) {
    current.overlay.webContents.send('reroll:paint', { message, comparison })
  }

  async function poll(current) {
    try {
      const frame = await current.service.request('rerollSample')
      if (current !== session) return
      const { overlay } = current
      if (frame.bounds) {
        const [x, y, width, height] = frame.bounds
        if (String(frame.bounds) !== current.bounds) {
          overlay.setBounds(screen.screenToDipRect(null, { x, y, width, height }))
          current.bounds = String(frame.bounds)
        }
      }
      if (frame.phase !== 'same' && frame.phase !== current.phase) {
        revision++
        current.phase = frame.phase
        const message = {
          background: '请切回游戏窗口，捕获将自动继续',
          waiting: '捕获已开始！等待洗练结果',
          reading: '正在等待词条稳定…',
          result: '正在识别词条…',
        }[frame.phase]
        paint(current, message)
        notify({ message, png: frame.png })
      }
      if (frame.phase === 'background') overlay.hide()
      else if (!overlay.isVisible()) overlay.showInactive()
      current.timer = setTimeout(() => poll(current), frame.phase === 'background' ? 350 : 110)
    } catch (error) {
      if (session === current) stop(error.message)
    }
  }

  async function toggle() {
    if (session) return stop()
    const service = createService({ project, cacheRoot: path.join(cacheRoot, 'live-reroll'), reroll: true })
    const overlay = new BrowserWindow({
      show: false, transparent: true, frame: false, focusable: false, skipTaskbar: true,
      resizable: false, hasShadow: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'reroll-overlay.cjs'), sandbox: true, contextIsolation: true },
    })
    overlay.setIgnoreMouseEvents(true)
    overlay.setAlwaysOnTop(true, 'screen-saver')
    const current = session = { overlay, service }
    revision++
    notify({ message: '正在连接国服游戏窗口…' })
    try {
      await overlay.loadFile(path.join(__dirname, 'reroll-overlay.html'))
      if (session !== current) return
      const { windows } = await service.request('windows')
      if (session !== current) return
      if (windows.length !== 1) throw Error('请打开且仅打开一个国服游戏窗口')
      await service.request('connect', { hwnd: windows[0].hwnd })
      if (session === current) void poll(current)
    } catch (error) {
      if (session === current) stop(error.message)
    }
  }

  function bind(key) {
    if (key === shortcut) return true
    if (key && (!/^F([1-9]|1[0-2])$/.test(key) || globalShortcut.isRegistered(key) || !globalShortcut.register(key, toggle))) return false
    if (shortcut) globalShortcut.unregister(shortcut)
    shortcut = key
    return true
  }
  function dispose() {
    bind('')
    stop()
  }
  web.on('did-start-navigation', (_, url, inPlace, mainFrame) => { if (mainFrame && !inPlace) dispose() })
  web.on('render-process-gone', dispose)
  window.on('closed', dispose)
  ipcMain.handle('reroll:control', (event, command, value) => {
    requireSender(event)
    if (command === 'bind') return bind(value)
    if (command === 'toggle') return toggle()
    if (command === 'dispose') return dispose()
    if (command === 'display' && session?.phase === 'result' && value.revision === revision) {
      paint(session, value.message, value.comparison)
    }
  })
}
module.exports = { register }
