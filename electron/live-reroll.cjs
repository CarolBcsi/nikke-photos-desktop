const path = require('node:path')
const fs = require('node:fs')
const { BrowserWindow, globalShortcut, ipcMain, screen, shell } = require('electron')
const { createService } = require('./maanikke.cjs')
const retryKey = 'Ctrl+Shift+F8'
const maxRetries = 10

function register({ window, project, cacheRoot, requireSender }) {
  const web = window.webContents
  const captureDir = path.join(cacheRoot, 'live-reroll')
  const failureFile = path.join(captureDir, 'last-failed.png')
  let shortcut, session, revision = 0
  let reviewKey = 'Ctrl+Shift+F7'
  const notify = data => {
    if (!web.isDestroyed()) web.send('reroll:state', { ...data, revision, running: !!session, retryBound: session?.retryBound, reviewBound:session?.reviewBound })
  }

  function stop(message = '已停止捕获') {
    const current = session
    if (!current) return
    session = null
    revision++
    clearTimeout(current.timer)
    if (current.retryBound) globalShortcut.unregister(retryKey)
    if (current.reviewBound) globalShortcut.unregister(reviewKey)
    current.panel.destroy()
    current.overlay.destroy()
    void current.service.stop()
    notify({ message })
  }

  function paint(current, message, comparison) {
    current.overlay.webContents.send('reroll:paint', { message, comparison })
  }

  function hideReview(current) {
    current.locked = false
    current.misses = 0
    current.drag = null
    current.editing = false
    current.review = null
    current.panel.hide()
    current.panel.webContents.send('review:state',null)
  }

  function fitEditor(current, { x, y, width }) {
    const {workArea:area} = screen.getDisplayMatching(current.overlay.getBounds())
    // The screenshot strips and the controls scale together with the panel width.
    const maxWidth = Math.min(area.width, Math.floor(area.height * 650 / 850))
    width = Math.min(maxWidth, Math.max(560, Math.round(width)))
    const height = Math.round(width * 850 / 650)
    x = Math.max(area.x, Math.min(Math.round(x), area.x + area.width - width))
    y = Math.max(area.y, Math.min(Math.round(y), area.y + area.height - height))
    current.panel.setBounds({x,y,width,height})
  }

  function placePanel(current) {
    const [x,y,width,height] = current.rect
    const scale = height/1080
    const [left,top,w,h] = current.editing ? [24,115,650,850] : [1248,715,256,48]
    const bounds = screen.screenToDipRect(null,{
      x:x+Math.round(left*width/1920), y:y+Math.round(top*scale),
      width:Math.round(w*scale), height:Math.round(h*scale)
    })
    if (!current.editing) return current.panel.setBounds(bounds)
    const saved = current.editorLayout
    if (saved) {
      const game = current.overlay.getBounds()
      bounds.x = game.x + saved.left
      bounds.y = game.y + saved.top
      bounds.width = saved.width
    }
    fitEditor(current,bounds)
  }

  function showReview(current,editing) {
    current.drag=null
    current.editing=editing
    current.panelRevision=revision
    placePanel(current)
    current.panel.webContents.send('review:state',{
      revision, editing, incomplete:current.review.incomplete,
      ...(editing ? current.review : {})
    })
    if (!current.panel.isVisible()) current.panel.showInactive()
  }

  function toggleReview() {
    if (!session?.review || session.phase!=='result') return
    const current=session
    if (!current.editing) {
      current.retryAt=null
      paint(current,'正在核对词条，自动重试已暂停')
      showReview(current,true)
    } else {
      paint(current,current.review.message,current.review.comparison)
      showReview(current,false)
      if (current.review.incomplete && current.retries<maxRetries) current.retryAt=Date.now()+300
    }
  }

  ipcMain.on('review:action',(event,{command,token,rows})=>{
    if (!session || event.sender!==session.panel.webContents || token!==session.panelRevision || !session.review) return
    if (command==='toggle') return toggleReview()
    if (!session.editing) return
    if (command==='move' || command==='resize') {
      session.drag={command, ...session.panel.getBounds()}
      return
    }
    if (command==='drag' && session.drag && Number.isFinite(rows?.dx) && Number.isFinite(rows?.dy)) {
      const {command:mode,x,y,width}=session.drag
      const {dx,dy}=rows
      const delta=Math.abs(dx)>Math.abs(dy)*650/850 ? dx : dy*650/850
      fitEditor(session,mode==='move' ? {x:x+dx,y:y+dy,width} : {x,y,width:width+delta})
      const panel=session.panel.getBounds()
      const game=session.overlay.getBounds()
      session.editorLayout={left:panel.x-game.x,top:panel.y-game.y,width:panel.width}
      return
    }
    if (command==='reread') return reread(true)
    if (command==='apply' && Array.isArray(rows) && rows.length===6) {
      revision++
      session.retryAt=null
      session.png=session.review.png
      hideReview(session)
      session.locked=true
      notify({ correction:rows, corrected:true, message:'已手动核对洗练结果' })
    }
  })

  function reread(explicit=false) {
    if (session?.phase !== 'result' || (session.editing && explicit!==true)) return
    hideReview(session)
    revision++
    session.retries = 0
    session.retryAt = 0
    const message = '正在重新捕获词条…'
    paint(session, message)
    notify({ message, resetRows:true })
  }

  function failed(current, reason) {
    let message = reason
    if (current.retries < maxRetries) {
      current.retryAt = Date.now() + 300
      message += ' · 即将重试 ' + (current.retries + 1) + '/' + maxRetries
    } else {
      current.locked = !!current.review
      message += ' · 已重试 ' + maxRetries + ' 次'
      if (current.retryBound) message += '，按 ' + retryKey + ' 重新识别'
    }
    if (current.retries === 0 || current.retries === maxRetries) {
      try {
        fs.writeFileSync(failureFile, current.png, 'base64')
      } catch (error) {
        message += ' · 失败截图保存失败（' + error.code + '）'
      }
    }
    paint(current, message)
    notify({ message })
  }

  async function poll(current) {
    try {
      const retryAt = current.retryAt
      const refresh = retryAt != null && Date.now() >= retryAt
      const frame = await current.service.request('rerollSample', {
        refresh, presenceOnly: current.editing || current.locked,
      })
      if (current !== session) return
      const { overlay } = current
      if (frame.bounds) {
        const [x, y, width, height] = frame.bounds
        if (String(frame.bounds) !== current.bounds) {
          overlay.setBounds(screen.screenToDipRect(null, { x, y, width, height }))
          current.bounds = String(frame.bounds)
          current.rect = frame.bounds
          if (current.review) placePanel(current)
        }
      }
      // A sample started before the editor opened can still return new text.
      if (current.editing || current.locked) {
        if (frame.phase === 'background') {
          current.panel.hide()
          overlay.hide()
        } else {
          if (!overlay.isVisible()) overlay.showInactive()
          if (current.review && !current.panel.isVisible()) current.panel.showInactive()
        }
        const missing = frame.phase === 'waiting' || frame.phase === 'background'
        current.misses = missing ? current.misses + 1 : 0
        if (current.misses < 3) {
          current.timer = setTimeout(() => poll(current),110)
          return
        }
      }
      const retry = (frame.phase === 'same' || frame.phase === 'result') && refresh && current.retryAt === retryAt
      // While both decision buttons remain visible, a transient change in
      // the text must not clear the review snapshot or restart the retry budget.
      const settling = current.review && frame.phase === 'reading'
      if (retry || (!settling && frame.phase !== 'same' && frame.phase !== current.phase)) {
        if (!retry) hideReview(current)
        revision++
        current.phase = retry ? 'result' : frame.phase
        current.png = frame.png
        current.retries = retry && retryAt !== 0 ? current.retries + 1 : 0
        current.retryAt = null
        const message = {
          background: '请切回游戏窗口，捕获将自动继续',
          waiting: '捕获已开始！等待洗练结果',
          reading: '正在等待词条稳定…',
          result: current.retries ? '正在重试 ' + current.retries + '/' + maxRetries : '正在识别词条…',
        }[current.phase]
        paint(current, message)
        notify({ message, png: frame.png, resetRows: frame.phase === 'waiting' || frame.phase === 'background' })
      }
      if (frame.phase === 'background') overlay.hide()
      else if (!overlay.isVisible()) overlay.showInactive()
      const delay = frame.phase === 'background' ? 350 : 110
      current.timer = setTimeout(() => poll(current), settling || current.retryAt == null ? delay : Math.min(delay, current.retryAt - Date.now()))
    } catch (error) {
      if (session === current) stop(error.message)
    }
  }

  async function toggle() {
    if (session) return stop()
    const service = createService({ project, cacheRoot: captureDir, reroll: true })
    const overlay = new BrowserWindow({
      show: false, transparent: true, frame: false, focusable: false, skipTaskbar: true,
      resizable: false, hasShadow: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'reroll-overlay.cjs'), sandbox: true, contextIsolation: true },
    })
    overlay.setIgnoreMouseEvents(true)
    overlay.setAlwaysOnTop(true, 'screen-saver')
    // Only this small window accepts clicks. Never activate it: the sampler
    // treats loss of game focus as leaving the current result.
    const panel = new BrowserWindow({
      show:false, frame:false, focusable:false, skipTaskbar:true, resizable:false,
      fullscreenable:false, hasShadow:false, backgroundColor:'#101c2a',
      webPreferences:{preload:path.join(__dirname,'reroll-review.cjs'),sandbox:true,contextIsolation:true}
    })
    panel.setAlwaysOnTop(true,'screen-saver')
    const retryBound = !globalShortcut.isRegistered(retryKey) && globalShortcut.register(retryKey, reread)
    const reviewBound = !globalShortcut.isRegistered(reviewKey) && globalShortcut.register(reviewKey,toggleReview)
    const current = session = { overlay, panel, service, retryBound, reviewBound }
    revision++
    notify({ message: '正在连接国服游戏窗口…' })
    try {
      await Promise.all([overlay.loadFile(path.join(__dirname, 'reroll-overlay.html')), panel.loadURL('nikke://app/reroll-review.html')])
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
    if (command==='reviewKey') {
      if (!/^Ctrl\+Shift\+F([1-79]|1[0-2])$/.test(value)) return false
      if (session && (!session.reviewBound || reviewKey!==value)) {
        if (globalShortcut.isRegistered(value) || !globalShortcut.register(value,toggleReview)) return false
        if (session.reviewBound) globalShortcut.unregister(reviewKey)
        session.reviewBound=true
      }
      reviewKey=value
      return true
    }
    if (command === 'bind') return bind(value)
    if (command === 'toggle') return toggle()
    if (command === 'dispose') return dispose()
    if (command === 'showFailure') {
      if (!fs.existsSync(failureFile)) return false
      shell.showItemInFolder(failureFile)
      return true
    }
    if (session?.phase === 'result' && !session.editing && value?.revision === revision) {
      if (command==='failed' && (value.obscured || value.voting) && session.retries<maxRetries) {
        return failed(session,value.obscured ? '提示条遮挡词条，等待消退' : '正在多帧核对数值')
      }
      if (value.review) {
        const incomplete = command==='failed'
        const updateButton = session.review?.incomplete !== incomplete
        session.review={...value.review,png:session.png,incomplete,message:value.message,comparison:value.comparison}
        if (updateButton) showReview(session,false)
      }
      if (command === 'failed') failed(session, value.message)
      if (command === 'display') {
        session.locked=true
        session.retryAt=null
        paint(session, value.message, value.comparison)
      }
    }
  })
}
module.exports = { register }
