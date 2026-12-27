import {useEffect, useRef, useState} from 'react'
import { listProfiles, readPublicBackup, unlinkPublicRoster } from '../lib/profileStore.js'

export default function BlablaAccountImport({onReady}) {
  const bridge = window.nikkeDesktop?.blablalink
  const profiles = listProfiles().filter(p => p.publicRoster)
  const [boundId, setBoundId] = useState(profiles[0]?.id || '')
  const bound = profiles.find(p => p.id === boundId)
  const [url, setUrl] = useState('')
  const [areas, setAreas] = useState([])
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState(false)
  const [identity, setIdentity] = useState(null)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const alive = useRef(true)
  const running = useRef(false)
  const generation = useRef(0)

  useEffect(() => {
    alive.current = true
    const unsubscribe = bridge.subscribe(state => {
      if (alive.current && state.phase) setProgress(state.phase)
    })
    return () => {
      alive.current = false
      generation.current += 1
      unsubscribe()
      bridge.cancel().catch(() => {})
    }
  }, [bridge])

  const perform = async action => {
    if (running.current) return
    running.current = true
    const token = ++generation.current
    setBusy(true)
    setError('')
    setProgress('')
    try {
      await action(() => alive.current && generation.current === token)
    } catch (problem) {
      if (alive.current && generation.current === token) setError(problem.message)
    } finally {
      running.current = false
      if (alive.current) setBusy(false)
    }
  }
  const query = () => perform(async current => {
    setAreas([])
    const results = await bridge.publicProfile(bound?.publicRoster.url || url.trim())
    if (!current()) return
    setProgress('')
    if (bound) {
      const result = results.find(row => row.areaId === bound.publicRoster.area)
      if (!result) throw new Error('绑定的区服未返回，已停止更新。')
      onReady(result, bound)
    } else if (results.length === 1) onReady(results[0])
    else setAreas(results)
  })
  const downloadBackup = () => perform(async () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([readPublicBackup(bound.id)], { type: 'application/json' }))
    link.download = 'BLA-更新前备份.json'
    link.click()
    URL.revokeObjectURL(link.href)
  })
  const openLogin = () => perform(async current => {
    await bridge.open()
    if (current()) {
      setOpened(true)
      setIdentity(null)
      setProgress('在官方窗口登录并选择游戏账号，再通过“账号导入 → 返回账号导入”菜单或关闭登录窗口返回这里。')
    }
  })
  const inspect = () => perform(async current => {
    setIdentity(null)
    const next = await bridge.inspect()
    if (current()) {
      setIdentity(next)
      setProgress('请核对当前账号与区服，再读取角色数据。')
    }
  })
  const collect = () => perform(async current => {
    const data = await bridge.collect(identity.id)
    if (current()) onReady(data)
  })
  const cancel = async () => {
    generation.current += 1
    setIdentity(null)
    setOpened(false)
    setProgress('本次读取已取消，可重新打开登录窗口。')
    try { await bridge.cancel() }
    catch (problem) { if (alive.current) setError(problem.message) }
  }
  const logout = () => perform(async current => {
    await bridge.logout()
    if (current()) {
      setIdentity(null)
      setOpened(false)
      setProgress('登录状态已清除。')
    }
  })

  return <section className="blabla-import" aria-label="国际服账号直接导入">
    <h3>国际服账号直接导入</h3>
    <div className="public-roster">
      <strong>BlaBlaLink 公开主页导入</strong>
      <p>需要公开个人资料和妮姬列表。点击查询或手动更新时，仅将主页公开 ID 发送给第三方 <b>nikke-api.pages.dev</b>，不发送登录凭据或本地存档。确认导入后，主页链接和区服会保存在本机。</p>
      {profiles.length > 0 && <select aria-label="已绑定主页" className="inp" disabled={busy} value={boundId}
        onChange={e => { setBoundId(e.target.value); setAreas([]); setUrl('') }}>
        <option value="">添加主页或其他区服</option>
        {profiles.map(p => <option key={p.id} value={p.id}>{p.name} · 区服 {p.publicRoster.area} · {new Date(p.publicRoster.time).toLocaleString()}</option>)}
      </select>}
      {!bound && <input className="dlg-input" aria-label="公开主页链接" placeholder="https://www.blablalink.com/user?openid=…"
        value={url} disabled={busy} onChange={e => { setUrl(e.target.value); setAreas([]) }} />}
      <div className="blabla-actions">
        <button className="btn btn-primary" disabled={busy || (!bound && !url.trim())} onClick={query}>{bound ? '手动更新' : '查询公开主页'}</button>
        {bound && <button className="btn" disabled={busy} onClick={() => perform(async () => {
          unlinkPublicRoster(bound.id)
          setBoundId('')
          setUrl('')
          setProgress('已移除链接，原存档已保留。')
        })}>移除链接</button>}
        {bound && readPublicBackup(bound.id) && <button className="btn" disabled={busy} onClick={downloadBackup}>导出上次更新前备份</button>}
      </div>
      {areas.map(row => <button className="btn" key={row.areaId} disabled={busy}
        onClick={() => perform(async () => onReady(row))}>区服 {row.areaId} · {row.characters.length} 名妮姬</button>)}
    </div>
    <details>
    <summary>官方登录导入</summary>
    <p>登录 BlaBlaLink 后读取账号，在预览中确认导入。</p>
    <div className="blabla-actions">
      <button className="btn btn-primary" disabled={busy} onClick={openLogin}>{opened ? '打开登录窗口' : '登录 BlaBlaLink'}</button>
      {opened && <button className="btn" disabled={busy} onClick={inspect}>我已登录，读取账号信息</button>}
      <button className="btn" disabled={busy} onClick={logout}>清除登录状态</button>
    </div>
    {identity && <div className="blabla-identity">
      <dl><div><dt>游戏账号</dt><dd>{identity.profileName}</dd></div><div><dt>区服编号</dt><dd>{identity.areaId}</dd></div></dl>
      <button className="btn btn-primary" disabled={busy} onClick={collect}>确认账号并读取角色数据</button>
      <p className="import-hint">需要换号或切换区服时，在官方窗口完成后重新读取账号信息。</p>
    </div>}
    <p className="import-hint">登录状态保留到本次软件退出。密码和验证码在官方页面填写。</p>
    </details>
    {busy && <button className="btn" onClick={cancel}>取消读取</button>}
    {progress && <p className="import-hint" role="status">{progress}</p>}
    {error && <p className="dlg-error" role="alert">{error}</p>}
  </section>
}
