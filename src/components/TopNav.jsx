import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import '../styles/nikkeTools.css'
import { CURRENT_VERSION } from '../data/changelog.js'
import { t } from '../lib/i18n.js'
import UiIcon from './UiIcon.jsx'
import { getCurrentProfile, subscribeProfiles, listProfiles, setCurrentProfile } from '../lib/profileStore.js'
import { THEME_DARK, THEME_LIGHT, currentTheme, hasManualTheme, setTheme } from '../lib/theme.js'

const tabIcons = ['people','edit','chart','grid','spark','scan','more']
const TABS = [
  { to: '/', label: '角色管理' },
  { to: '/data', label: '数据录入' },
  { to: '/stats', label: '数据统计' },
  { to: '/tools', label: '妮姬工具' },
  { to: '/recruitment', label: '招募模拟' },
  { to: '/equipment-collection', label: '装备采集' },
  { to: '/my', label: '更多' },
]

/** 月亮 = 切到夜间；太阳 = 切回白天（图标显示"点下去会变成什么"） */
function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M13.4 9.6A5.2 5.2 0 0 1 6.4 2.6a5.7 5.7 0 1 0 7 7Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * 顶部导航：宽屏是一排文字 Tab；窄屏（手机）收进左侧抽屉——
 * 「亖」按钮打开，抽屉里同时放当前存档入口与版本号（这些在手机顶栏放不下）。
 * 显隐全部由 CSS 断点控制：桌面下汉堡与抽屉都不显示，观感与从前一致。
 */
export default function TopNav() {
  const { pathname } = useLocation()
  const [profilesOpen, setProfilesOpen] = useState(false)
  useEffect(() => {
    if (!profilesOpen) return
    const close = e => {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !e.target.closest('.profile-picker'))) setProfilesOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [profilesOpen])
  const roleActive = pathname === '/' || pathname.startsWith('/character/') || pathname === '/my-nikke'
  const moreActive = ['/my', '/settings', '/profiles', '/schemes', '/bot-share', '/changelog', '/about'].includes(pathname) || pathname.startsWith('/custom-nikke/')
  const tabActive = (item, isActive) => item.to === '/' ? roleActive : item.to === '/my' ? moreActive : item.to === '/equipment-collection' ? isActive || pathname === '/automation-diagnostics' : isActive
  const [profile, setProfile] = useState(() => getCurrentProfile())
  const [menuOpen, setMenuOpen] = useState(false)
  const [theme, setThemeState] = useState(() => currentTheme())

  // 常驻组件：切换 / 改名后要即时刷新，因此订阅存档变更而不是只在挂载时读一次
  useEffect(() => subscribeProfiles(() => setProfile(getCurrentProfile())), [])

  // 与首屏内联脚本对齐一次（极少数环境下，脚本在 head 里读到的系统偏好与 React 挂载时不同，
  // 这里以 React 读到的为准，避免"按钮文案说浅色、页面却是深色"的矛盾）
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme())
  }, [])

  // 跟随系统：用户没手动选过时，系统外观变化（日落自动切换等）实时跟随；
  // 加载瞬间系统值未就绪的极端情况（内嵌浏览器常见）也会在被纠正时自动对齐
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return undefined
    const onChange = (event) => {
      if (hasManualTheme()) return
      const next = event.matches ? THEME_DARK : THEME_LIGHT
      setThemeState(next)
      document.documentElement.setAttribute('data-theme', next)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  // 第三道对齐：个别内嵌浏览器的加载早期会给出与最终不同的系统偏好、且不发 change 事件，
  // 窗口 load 与挂载 1.2 秒后再各以最终值对齐一次；手动选过的用户不受影响（正常环境就是 no-op）
  useEffect(() => {
    const sync = () => {
      if (hasManualTheme()) return
      const next = currentTheme()
      setThemeState(next)
      document.documentElement.setAttribute('data-theme', next)
    }
    if (document.readyState === 'complete') sync()
    else window.addEventListener('load', sync, { once: true })
    const timer = window.setTimeout(sync, 1200)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('load', sync)
    }
  }, [])

  const toggleTheme = () => {
    const next = theme === THEME_DARK ? THEME_LIGHT : THEME_DARK
    setTheme(next)
    setThemeState(next)
  }

  // Escape 关闭抽屉（与站内弹窗同一套习惯）
  useEffect(() => {
    if (!menuOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="nav-burger" onClick={() => setMenuOpen(true)} aria-label={t('打开导航菜单')}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path d="M3 5h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M3 9h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M3 13h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        <div className="brand">
          <img src="./favicon.ico" width="32" height="32" alt=""/>
          <span>NIKKE <i>Photos</i></span>
        </div>
        <nav className="tabs">
          {TABS.map((item,i) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => (tabActive(item, isActive) ? 'tab active' : 'tab')}>
              <UiIcon name={tabIcons[i]}/>{t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className="topbar-right">
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === THEME_DARK ? t('切换到浅色外观') : t('切换到深色外观')}
            title={theme === THEME_DARK ? t('切换到浅色外观') : t('切换到深色外观')}
          >
            {theme === THEME_DARK ? <SunIcon /> : <MoonIcon />}
          </button>
          <div className="profile-picker">
            <button className="current-profile" aria-expanded={profilesOpen} onClick={()=>setProfilesOpen(!profilesOpen)} title="切换或管理存档">
              <UiIcon name="people"/><strong>{profile.name}</strong><UiIcon name="down"/>
            </button>
            {profilesOpen && <div className="profile-menu">
              <b>切换存档</b>
              {listProfiles().map(item=><button key={item.id} className={item.id===profile.id?'chosen':''} onClick={()=>{
                setProfilesOpen(false)
                if (item.id===profile.id) return
                if (!window.confirm('切换到「'+item.name+'」将重新加载页面，未保存的修改会丢失。确认切换？')) return
                if(setCurrentProfile(item.id)) window.location.reload()
              }}><span>{item.name}</span><small>Lv.{item.synchroLevel}</small></button>)}
              <Link to="/profiles" onClick={()=>setProfilesOpen(false)}>管理存档 <UiIcon name="arrow"/></Link>
            </div>}
          </div>
        </div>
      </div>

      {menuOpen ? (
        <div
          className="nav-drawer-mask"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeMenu()
          }}
        >
          <nav className="nav-drawer" aria-label={t('导航菜单')}>
            <div className="nav-drawer-head">
              <span className="dot" />
              NIKKE Photos
            </div>

            <div className="nav-drawer-tabs">
              {TABS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => (tabActive(item, isActive) ? 'nav-drawer-tab active' : 'nav-drawer-tab')}
                  onClick={closeMenu}
                >
                  {t(item.label)}
                </NavLink>
              ))}
            </div>

            <div className="nav-drawer-foot">
              <button type="button" className="nav-drawer-theme" onClick={toggleTheme}>
                {theme === THEME_DARK ? <SunIcon /> : <MoonIcon />}
                <span>{theme === THEME_DARK ? t('切换到浅色外观') : t('切换到深色外观')}</span>
              </button>
              <Link className="nav-drawer-profile" to="/profiles" onClick={closeMenu}>
                {t('当前存档：')}<strong>{profile.name}</strong>
              </Link>
              <span className="nav-drawer-version">v{CURRENT_VERSION}</span>
            </div>
          </nav>
        </div>
      ) : null}
      {roleActive && pathname!=="/" && <nav className="role-subnav" aria-label={t('角色管理')}>
        <NavLink to="/" end>{t('角色列表')}</NavLink>
        <NavLink to="/my-nikke">{t('我的妮姬')}</NavLink>
      </nav>}
    </header>
  )
}
