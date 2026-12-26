import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Gamepad2,
  Home,
  LayoutGrid,
  Lock,
  Maximize2,
  MessageSquare,
  Minus,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  XCircle,
} from 'lucide-react'
import nopusLogo from './assets/nopus_logo.png'
import introVideo from './assets/intro_hd.mp4'
import { callNopus, SYSTEM_CATALOG, windowControl } from './ipc'

interface InfraStatus {
  steam_found: boolean
  steam_path: string
  dwmapi_present: boolean
  xinput_present: boolean
  core_dll_present: boolean
  toml_present: boolean
  lua_dir_present: boolean
  ready: boolean
}

interface InstalledGame {
  app_id: string
  name: string
  install_dir: string
  size_on_disk: number
}

interface LuaGameEntry {
  app_id: string
  file_name: string
  depot_count: number
  active_depots: string[]
  installed_on_system: boolean
  in_depotkeys: boolean
  name?: string | null
  exe_path?: string | null
  install_dir?: string | null
}

interface InitPayload {
  cache_dir: string
  games_dir?: string
  depotkeys_count: number
  infra: InfraStatus
  installed_games: InstalledGame[]
  lua_games: LuaGameEntry[]
}

interface SteamProfile {
  ok: boolean
  steam_id: string
  account_name: string
  persona_name: string
  member_since: string
  avatar_url: string
  level: number
  friends: { name: string; status: string; in_game: string | null }[]
}

interface DlcInfo {
  app_id: string
  name: string
  header_image: string
  has_key: boolean
  enabled_in_lua: boolean
}

interface TrailerMovie {
  name: string
  thumbnail: string
  mp4_url: string
  webm_url: string
}

interface SteamAppLookup {
  ok: boolean
  app_id: string
  name: string
  short_description: string
  header_image: string
  background: string
  developers: string[]
  publishers: string[]
  release_date: string
  price_text: string
  metacritic: number | null
  genres: string[]
  screenshots: string[]
  movies: TrailerMovie[]
  pc_requirements: {
    minimum: string
    recommended: string
  }
  dlc_ids: DlcInfo[]
  matched_depots: { depot_id: string; key: string }[]
  installed_on_system: boolean
  in_lua: boolean
  exe_path?: string
  install_dir?: string
  message: string
}

interface StoreCapsule {
  id: string
  name: string
  header_image: string
  large_capsule_image: string
  screenshots?: string[]
  genres?: string[]
  original_price?: string
  price_text: string
  discount_percent: number
  in_depotkeys: boolean
}

interface StoreFeaturedPayload {
  ok: boolean
  featured: StoreCapsule[]
  new_releases: StoreCapsule[]
  top_sellers: StoreCapsule[]
  message: string
}

interface ActionResult {
  ok: boolean
  count?: number
  message: string
}

type TabKey = 'store' | 'library' | 'profile' | 'settings'
type LibFilter = 'all' | 'has_dlc' | 'installed'

function GitHubLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  )
}

function WindowsIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.9-1.801" />
    </svg>
  )
}

function getHeroShots(item: StoreCapsule): string[] {
  if (item.screenshots && item.screenshots.length >= 4) {
    return item.screenshots.slice(0, 4)
  }
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_hero.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/capsule_616x353.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_600x900.jpg`,
  ]
}

export default function App() {
  const [showIntro, setShowIntro] = useState(() => !localStorage.getItem('nopus_intro_seen_v2'))
  const [introMuted, setIntroMuted] = useState(true)

  const [tab, setTab] = useState<TabKey>('store')
  const [filter, setFilter] = useState<LibFilter>('all')
  const [search, setSearch] = useState('')
  const [steamPath, setSteamPath] = useState('')
  const [data, setData] = useState<InitPayload | null>(null)
  const [profile, setProfile] = useState<SteamProfile | null>(null)
  const [store, setStore] = useState<StoreFeaturedPayload | null>(null)
  const [carouselIdx, setCarouselIdx] = useState(0)
  const [heroHoverShot, setHeroHoverShot] = useState<string | null>(null)

  const [storeQuery, setStoreQuery] = useState('')
  const [storeResults, setStoreResults] = useState<StoreCapsule[] | null>(null)

  const [selectedStoreGame, setSelectedStoreGame] = useState<SteamAppLookup | null>(null)
  const [selectedLibAppId, setSelectedLibAppId] = useState<string | null>(null)
  const [selectedLibDetail, setSelectedLibDetail] = useState<SteamAppLookup | null>(null)

  const [resolvedNames, setResolvedNames] = useState<Record<string, string>>({})

  const [showAddModal, setShowAddModal] = useState(false)
  const [showFriendsDrawer, setShowFriendsDrawer] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const [notifications, setNotifications] = useState<string[]>([])
  const [storeDropdown, setStoreDropdown] = useState<'browse' | 'top' | 'cat' | null>(null)
  const [storeListTab, setStoreListTab] = useState<'new' | 'top'>('new')
  const [hoveredStoreRow, setHoveredStoreRow] = useState<StoreCapsule | null>(null)
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('nopus_wishlist') || '[]')
    } catch {
      return []
    }
  })
  const [libCoverSize, setLibCoverSize] = useState<'sm' | 'md' | 'lg'>('md')
  const [addSearch, setAddSearch] = useState('')
  const [addSearchResults, setAddSearchResults] = useState<StoreCapsule[]>([])
  const [dragActive, setDragActive] = useState(false)
  const [exeInput, setExeInput] = useState('')

  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)

  const closeIntro = () => {
    localStorage.setItem('nopus_intro_seen_v2', '1')
    setShowIntro(false)
  }

  const notify = (ok: boolean, text: string) => {
    setToast({ ok, text })
    setNotifications((prev) => [text, ...prev].slice(0, 8))
    setTimeout(() => setToast(null), 4000)
  }

  const toggleWishlist = (appId: string) => {
    setWishlist((prev) => {
      const next = prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
      localStorage.setItem('nopus_wishlist', JSON.stringify(next))
      return next
    })
  }

  const refreshState = async (overridePath?: string) => {
    const res = await callNopus<InitPayload>('init', {
      steam_path: overridePath ?? steamPath,
    })
    setData(res)
    if (!steamPath && res.infra?.steam_path) {
      setSteamPath(res.infra.steam_path)
    }

    const instSet = new Set(res.installed_games.map((g) => g.app_id))
    for (const lg of res.lua_games) {
      if (!instSet.has(lg.app_id) && !resolvedNames[lg.app_id]) {
        callNopus<SteamAppLookup>('lookup_app', {
          steam_path: overridePath ?? steamPath,
          app_id: lg.app_id,
        }).then((info) => {
          if (info?.ok && info.name) {
            setResolvedNames((prev) => ({ ...prev, [lg.app_id]: info.name }))
          }
        })
      }
    }
  }

  useEffect(() => {
    refreshState()
    callNopus<StoreFeaturedPayload>('get_store_featured').then((s) => {
      if (s) setStore(s)
    })
    callNopus<SteamProfile>('get_steam_profile', { steam_path: steamPath }).then((p) => {
      if (p) setProfile(p)
    })
  }, [])

  useEffect(() => {
    setHeroHoverShot(null)
  }, [carouselIdx])

  useEffect(() => {
    const q = storeQuery.trim()
    if (!q) {
      setStoreResults(null)
      return
    }
    const t = setTimeout(async () => {
      const rows = await callNopus<StoreCapsule[]>('search_store', { query: q })
      setStoreResults(Array.isArray(rows) ? rows : [])
    }, 250)
    return () => clearTimeout(t)
  }, [storeQuery])

  useEffect(() => {
    const q = addSearch.trim()
    if (!q || !showAddModal) {
      setAddSearchResults([])
      return
    }
    const t = setTimeout(async () => {
      const rows = await callNopus<StoreCapsule[]>('search_store', { query: q })
      setAddSearchResults(Array.isArray(rows) ? rows : [])
    }, 250)
    return () => clearTimeout(t)
  }, [addSearch, showAddModal])

  const combinedGames = useMemo(() => {
    if (!data) return []
    const installedMap = new Map<string, InstalledGame>()
    for (const g of data.installed_games) {
      installedMap.set(g.app_id, g)
    }
    const luaMap = new Map<string, LuaGameEntry>()
    for (const l of data.lua_games) {
      luaMap.set(l.app_id, l)
    }

    const allIds = new Set<string>([...installedMap.keys(), ...luaMap.keys()])
    const items = Array.from(allIds).map((appId) => {
      const inst = installedMap.get(appId)
      const lua = luaMap.get(appId)
      return {
        app_id: appId,
        name: inst?.name || lua?.name || resolvedNames[appId] || `Steam App #${appId}`,
        installed_on_system: Boolean(inst) || Boolean(lua?.installed_on_system),
        in_lua: Boolean(lua),
        depot_count: lua?.depot_count ?? 0,
      }
    })

    return items.filter((item) => {
      const q = search.trim().toLowerCase()
      if (q && !item.name.toLowerCase().includes(q) && !item.app_id.includes(q)) {
        return false
      }
      if (filter === 'installed') return item.installed_on_system
      if (filter === 'has_dlc') return item.depot_count > 1
      return true
    })
  }, [data, resolvedNames, search, filter])

  const libraryIdsSet = useMemo(
    () => new Set(combinedGames.map((g) => g.app_id)),
    [combinedGames]
  )

  const openStoreDetail = async (appId: string) => {
    setBusy(`store_${appId}`)
    const res = await callNopus<SteamAppLookup>('lookup_app', {
      steam_path: steamPath,
      app_id: appId,
    })
    setBusy(null)
    if (res.ok) {
      setSelectedStoreGame(res)
      setTab('store')
    } else {
      notify(false, res.message)
    }
  }

  const openLibraryGame = async (appId: string) => {
    setSelectedLibAppId(appId)
    setBusy(`lib_${appId}`)
    const res = await callNopus<SteamAppLookup>('lookup_app', {
      steam_path: steamPath,
      app_id: appId,
    })
    setBusy(null)
    if (res.ok) {
      setSelectedLibDetail(res)
      setExeInput(res.exe_path || '')
      if (res.name) {
        setResolvedNames((prev) => ({ ...prev, [appId]: res.name }))
      }
    }
  }

  const handleFixAll = async () => {
    setBusy('fix')
    const res = await callNopus<ActionResult>('fix_all', { steam_path: steamPath })
    setBusy(null)
    notify(res.ok, res.message)
    await refreshState()
  }

  const handleInstallInfra = async () => {
    setBusy('infra')
    const res = await callNopus<ActionResult>('install_opensteamtool', { steam_path: steamPath })
    setBusy(null)
    notify(res.ok, res.message)
    await refreshState()
  }

  const handleRestartSteam = async () => {
    setBusy('steam')
    const res = await callNopus<ActionResult>('restart_steam', { steam_path: steamPath })
    setBusy(null)
    notify(res.ok, res.message)
  }

  const handleSyncDepotKeys = async () => {
    setBusy('depotkeys')
    const res = await callNopus<ActionResult>('sync_depotkeys')
    setBusy(null)
    notify(res.ok, res.message)
    await refreshState()
  }

  const handleAddGameById = async (appId: string, existing?: SteamAppLookup | null) => {
    setBusy(`add_${appId}`)
    const detail =
      existing ??
      (await callNopus<SteamAppLookup>('lookup_app', {
        steam_path: steamPath,
        app_id: appId,
      }))

    const depots: { depot_id: string; key?: string }[] = []
    if (detail?.ok) {
      for (const m of detail.matched_depots) {
        depots.push({ depot_id: m.depot_id, key: m.key })
      }
      for (const d of detail.dlc_ids) {
        if (d.has_key) {
          depots.push({ depot_id: d.app_id })
        }
      }
    }

    const res = await callNopus<ActionResult>('add_game', {
      steam_path: steamPath,
      app_id: appId,
      depots,
    })
    setBusy(null)
    notify(res.ok, res.message)
    if (res.ok) {
      if (detail?.name) {
        setResolvedNames((prev) => ({ ...prev, [appId]: detail.name }))
      }
      await refreshState()
      if (selectedStoreGame?.app_id === appId) {
        setSelectedStoreGame({ ...selectedStoreGame, in_lua: true })
      }
      if (selectedLibDetail?.app_id === appId) {
        setSelectedLibDetail({ ...selectedLibDetail, in_lua: true })
      }
    }
  }

  const handleToggleDlc = async (appId: string, dlcId: string, enable: boolean) => {
    setBusy(`dlc_${dlcId}`)
    const res = await callNopus<ActionResult>('toggle_dlc', {
      steam_path: steamPath,
      app_id: appId,
      dlc_id: dlcId,
      enable,
    })
    setBusy(null)
    notify(res.ok, res.message)
    if (res.ok) {
      await refreshState()
      if (selectedLibAppId === appId) await openLibraryGame(appId)
      if (selectedStoreGame?.app_id === appId) await openStoreDetail(appId)
    }
  }

  const handleRemoveFromLibrary = async (appId: string) => {
    setBusy(`rm_${appId}`)
    const res = await callNopus<ActionResult>('remove_game', {
      steam_path: steamPath,
      app_id: appId,
    })
    setBusy(null)
    notify(res.ok, res.message)
    if (selectedLibAppId === appId) {
      setSelectedLibAppId(null)
      setSelectedLibDetail(null)
    }
    await refreshState()
  }

  const handleImportLuaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    for (const file of Array.from(files)) {
      const text = await file.text()
      const res = await callNopus<ActionResult>('import_lua', {
        steam_path: steamPath,
        file_name: file.name,
        content: text,
      })
      notify(res.ok, res.message)
    }
    await refreshState()
    setShowAddModal(false)
  }

  const featuredList = store?.featured ?? SYSTEM_CATALOG.slice(0, 8)
  const currentHero = featuredList[carouselIdx % Math.max(1, featuredList.length)]
  const heroShots = currentHero ? getHeroShots(currentHero) : []
  const storeGridItems = SYSTEM_CATALOG
  const personaName = profile?.ok && profile.persona_name ? profile.persona_name : 'Steam Profili'

  return (
    <div className="steam-shell">
      {/* One-Time Splash Intro Video */}
      {showIntro && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: '#080c12',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <video
            src={introVideo}
            autoPlay
            muted={introMuted}
            playsInline
            onEnded={closeIntro}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div style={{ position: 'absolute', bottom: 24, right: 24, display: 'flex', gap: 10 }}>
            <button
              className="steam-btn"
              onClick={() => setIntroMuted((m) => !m)}
              style={{ background: 'rgba(23, 29, 37, 0.85)' }}
            >
              {introMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>{introMuted ? 'Sesi Aç' : 'Sesi Kapat'}</span>
            </button>
            <button className="steam-btn steam-btn-blue" onClick={closeIntro}>
              <span>Atla</span>
            </button>
          </div>
        </div>
      )}

      {/* Authentic Steam Top Chrome */}
      <header
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          windowControl('window_drag')
        }}
        style={{
          background: '#171d25',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          flexShrink: 0,
        }}
      >
        {/* Row 1: Steam Top Menu + Right Profile Pill + Fix + Window Controls */}
        <div
          style={{
            height: 28,
            padding: '0 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11.5,
            color: '#9aa4ad',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <img src={nopusLogo} alt="Nopus" style={{ width: 15, height: 15, borderRadius: 3 }} />
              <span style={{ fontWeight: 700, color: '#dcdedf' }}>Nopus</span>
            </div>
            <MenuLink label="Görünüm" onClick={() => setTab('store')} />
            <MenuLink label="Arkadaşlar" onClick={() => setShowFriendsDrawer((v) => !v)} />
            <MenuLink label="Oyunlar" onClick={() => setShowAddModal(true)} />
            <MenuLink label="Yardım" onClick={() => setTab('settings')} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
            {/* Fix Icon */}
            <button
              className="steam-btn"
              style={{ padding: '2px 8px', fontSize: 11, background: 'rgba(102, 192, 244, 0.14)' }}
              onClick={handleFixAll}
              disabled={busy === 'fix'}
              title="Altyapıyı Onar ve Steam'i Yeniden Başlat (Fix)"
            >
              <Wrench size={12} />
              <span>{busy === 'fix' ? '...' : 'Fix'}</span>
            </button>

            {/* Notifications Bell */}
            <button
              onClick={() => setShowNotifs((v) => !v)}
              style={{
                padding: '3px 7px',
                borderRadius: 2,
                border: 'none',
                background: notifications.length > 0 ? '#3c5722' : '#242b35',
                color: notifications.length > 0 ? '#beee11' : '#9aa4ad',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
              }}
              title="Bildirimler"
            >
              <Bell size={12} />
              {notifications.length > 0 && <span>{notifications.length}</span>}
            </button>

            {showNotifs && (
              <div
                className="steam-panel"
                style={{
                  position: 'absolute',
                  top: 28,
                  right: 80,
                  width: 260,
                  background: '#1b222c',
                  border: '1px solid rgba(255,255,255,0.14)',
                  padding: 10,
                  zIndex: 950,
                  boxShadow: '0 10px 26px rgba(0,0,0,0.6)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
                  Bildirimler
                </div>
                {notifications.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: '#8f98a0' }}>Yeni bildirim yok.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {notifications.map((n, i) => (
                      <div key={i} style={{ fontSize: 11.5, color: '#c6d4df', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 4 }}>
                        {n}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Steam Profile Pill (Account Name + Avatar) */}
            <button
              onClick={() => setTab('profile')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '2px 8px',
                borderRadius: 2,
                border: 'none',
                background: '#242b35',
                color: '#dcdedf',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
              title={`Steam Profili • Açılış: ${profile?.member_since ?? '...'}`}
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={personaName}
                  style={{ width: 16, height: 16, borderRadius: 2 }}
                />
              ) : (
                <User size={13} color="#66c0f4" />
              )}
              <span>{personaName}</span>
            </button>

            <button
              className="steam-btn"
              style={{ padding: '3px 7px', background: 'transparent' }}
              onClick={() => windowControl('window_minimize')}
            >
              <Minus size={13} />
            </button>
            <button
              className="steam-btn"
              style={{ padding: '3px 7px', background: 'transparent' }}
              onClick={() => windowControl('window_maximize')}
            >
              <Maximize2 size={11} />
            </button>
            <button
              className="steam-btn steam-btn-danger"
              style={{ padding: '3px 7px', background: 'transparent' }}
              onClick={() => windowControl('window_close')}
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Row 2: Navigation Tabs */}
        <div
          style={{
            height: 40,
            padding: '0 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            background: '#171d25',
          }}
        >
          <div style={{ display: 'flex', gap: 2 }}>
            <button
              className="steam-btn"
              style={{ padding: 4, background: 'transparent', color: '#8f98a0' }}
              onClick={() => {
                if (tab === 'store' && selectedStoreGame) setSelectedStoreGame(null)
                else if (tab === 'library' && selectedLibAppId) setSelectedLibAppId(null)
              }}
            >
              <ArrowLeft size={16} />
            </button>
            <button
              className="steam-btn"
              style={{ padding: 4, background: 'transparent', color: '#8f98a0' }}
            >
              <ArrowRight size={16} />
            </button>
          </div>

          <nav style={{ display: 'flex', gap: 22, height: '100%' }}>
            <SteamNavTab
              active={tab === 'store'}
              label="MAĞAZA"
              onClick={() => {
                setTab('store')
                setSelectedStoreGame(null)
              }}
            />
            <SteamNavTab
              active={tab === 'library'}
              label="KÜTÜPHANE"
              onClick={() => setTab('library')}
            />
            <SteamNavTab
              active={tab === 'profile'}
              label={personaName.toUpperCase()}
              onClick={() => setTab('profile')}
            />
            <SteamNavTab
              active={tab === 'settings'}
              label="AYARLAR"
              onClick={() => setTab('settings')}
            />
          </nav>
        </div>

        {/* Row 3: Steam URL Bar (only in Store, matching screenshots 1 & 2) */}
        {tab === 'store' && (
          <div
            style={{
              height: 26,
              padding: '0 14px',
              background: '#131820',
              borderTop: '1px solid rgba(255,255,255,0.04)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 11.5,
              color: '#737d87',
            }}
          >
            <RotateCcw
              size={12}
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedStoreGame(null)}
            />
            <Lock size={11} color="#75b022" />
            <span>
              {selectedStoreGame
                ? `https://store.steampowered.com/app/${selectedStoreGame.app_id}/`
                : 'https://store.steampowered.com/'}
            </span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {/* STORE TAB */}
        {tab === 'store' && !selectedStoreGame && (
          <div className="scroll-area steam-store-bg" style={{ flex: 1, padding: '16px 24px' }}>
            <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Centered Steam Store Sub-Navbar (matching screenshot 1 & 2) */}
              <div
                style={{
                  height: 38,
                  padding: '0 12px',
                  background: 'linear-gradient(90deg, rgba(44, 68, 92, 0.92), rgba(33, 52, 72, 0.95))',
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
                }}
              >
                <div style={{ display: 'flex', gap: 20, fontSize: 12.5, fontWeight: 600, color: '#dcdedf', position: 'relative' }}>
                  <div style={{ position: 'relative' }}>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => setStoreDropdown((d) => (d === 'browse' ? null : 'browse'))}
                    >
                      Göz at ▾
                    </span>
                    {storeDropdown === 'browse' && (
                      <div className="steam-panel" style={{ position: 'absolute', top: 28, left: 0, width: 190, background: '#213245', padding: 6, zIndex: 800, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {[
                          { label: 'Mağaza Ana Sayfası', fn: () => setStoreQuery('') },
                          { label: 'Sistemde Mevcut (18)', fn: () => { setStoreQuery(''); setStoreListTab('new') } },
                          { label: 'İndirimdekiler', fn: () => setStoreQuery('$') },
                          { label: 'Oyun Ekle (.lua)', fn: () => setShowAddModal(true) },
                        ].map((it) => (
                          <button
                            key={it.label}
                            className="steam-btn"
                            style={{ justifyContent: 'flex-start', background: 'transparent', color: '#dcdedf', fontSize: 12 }}
                            onClick={() => { it.fn(); setStoreDropdown(null) }}
                          >
                            {it.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => setStoreDropdown((d) => (d === 'top' ? null : 'top'))}
                    >
                      En İyiler ▾
                    </span>
                    {storeDropdown === 'top' && (
                      <div className="steam-panel" style={{ position: 'absolute', top: 28, left: 0, width: 175, background: '#213245', padding: 6, zIndex: 800, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {[
                          { label: 'Çok Satanlar', fn: () => { setStoreQuery(''); setStoreListTab('top') } },
                          { label: 'Yeni ve Popüler', fn: () => { setStoreQuery(''); setStoreListTab('new') } },
                        ].map((it) => (
                          <button
                            key={it.label}
                            className="steam-btn"
                            style={{ justifyContent: 'flex-start', background: 'transparent', color: '#dcdedf', fontSize: 12 }}
                            onClick={() => { it.fn(); setStoreDropdown(null) }}
                          >
                            {it.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => setStoreDropdown((d) => (d === 'cat' ? null : 'cat'))}
                    >
                      Kategoriler ▾
                    </span>
                    {storeDropdown === 'cat' && (
                      <div className="steam-panel" style={{ position: 'absolute', top: 28, left: 0, width: 165, background: '#213245', padding: 6, zIndex: 800, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {['Aksiyon', 'RYO', 'Açık Dünya', 'Hayatta Kalma', 'Simülasyon', 'Souls-like'].map((c) => (
                          <button
                            key={c}
                            className="steam-btn"
                            style={{ justifyContent: 'flex-start', background: 'transparent', color: '#dcdedf', fontSize: 12 }}
                            onClick={() => { setStoreQuery(c); setStoreDropdown(null) }}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <span style={{ cursor: 'pointer' }} onClick={() => setShowAddModal(true)}>
                    Oyun Ekle
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', width: 220 }}>
                    <input
                      className="steam-input"
                      style={{
                        height: 26,
                        fontSize: 12,
                        background: '#316282',
                        borderColor: 'rgba(0,0,0,0.35)',
                        borderRadius: '2px 0 0 2px',
                      }}
                      placeholder="Mağazada ara..."
                      value={storeQuery}
                      onChange={(e) => setStoreQuery(e.target.value)}
                    />
                    <button
                      style={{
                        height: 26,
                        width: 28,
                        border: 'none',
                        background: '#66c0f4',
                        color: '#171d25',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        borderRadius: '0 2px 2px 0',
                      }}
                    >
                      <Search size={14} />
                    </button>
                  </div>
                  <span
                    onClick={() => {
                      if (wishlist.length > 0) openStoreDetail(wishlist[0])
                      else notify(true, 'İstek listeniz boş. Oyun detayından ekleyebilirsiniz.')
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12,
                      color: wishlist.length > 0 ? '#beee11' : '#8f98a0',
                      cursor: 'pointer',
                    }}
                  >
                    <Star size={13} />
                    İstek Listesi ({wishlist.length})
                  </span>
                </div>
              </div>

              {storeResults ? (
                <section>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff' }}>
                      "{storeQuery}" İÇİN ARAMA SONUÇLARI ({storeResults.length})
                    </div>
                    <button className="steam-btn" onClick={() => setStoreQuery('')}>
                      Aramayı Temizle
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                    {storeResults.map((item) => (
                      <StorePopularCard
                        key={item.id}
                        item={item}
                        inLibrary={libraryIdsSet.has(item.id)}
                        onOpen={() => openStoreDetail(item.id)}
                      />
                    ))}
                  </div>
                </section>
              ) : (
                <>
                  {/* Hero Carousel (matching screenshot 2) */}
                  <section style={{ position: 'relative' }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        letterSpacing: '0.07em',
                        color: '#ffffff',
                        marginBottom: 8,
                      }}
                    >
                      ÖNE ÇIKANLAR VE TAVSİYE EDİLENLER
                    </div>

                    {currentHero && (
                      <div style={{ position: 'relative' }}>
                        <button
                          onClick={() =>
                            setCarouselIdx((i) => (i - 1 + featuredList.length) % featuredList.length)
                          }
                          style={{
                            position: 'absolute',
                            left: -34,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: '#8f98a0',
                            cursor: 'pointer',
                            padding: 6,
                          }}
                        >
                          <ArrowLeft size={22} />
                        </button>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '616px 1fr',
                            background: '#0f161f',
                            boxShadow: '0 6px 24px rgba(0,0,0,0.55)',
                            height: 353,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{ position: 'relative', cursor: 'pointer', height: '100%' }}
                            onClick={() => openStoreDetail(currentHero.id)}
                          >
                            <img
                              src={
                                heroHoverShot ||
                                currentHero.large_capsule_image ||
                                currentHero.header_image
                              }
                              alt={currentHero.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                            {libraryIdsSet.has(currentHero.id) && (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  right: 8,
                                  background: '#1976d2',
                                  color: '#fff',
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '3px 8px',
                                  borderRadius: 2,
                                }}
                              >
                                KÜTÜPHANEDE
                              </span>
                            )}
                          </div>

                          <div
                            style={{
                              padding: '14px 16px',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              background: '#0f161f',
                            }}
                          >
                            <div>
                              <h2 style={{ fontSize: 21, fontWeight: 500, color: '#ffffff' }}>
                                {currentHero.name}
                              </h2>

                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '1fr 1fr',
                                  gap: 8,
                                  marginTop: 12,
                                }}
                              >
                                {heroShots.map((shotUrl, idx) => (
                                  <img
                                    key={idx}
                                    src={shotUrl}
                                    alt=""
                                    onMouseEnter={() => setHeroHoverShot(shotUrl)}
                                    onMouseLeave={() => setHeroHoverShot(null)}
                                    onClick={() => openStoreDetail(currentHero.id)}
                                    style={{
                                      width: '100%',
                                      height: 62,
                                      objectFit: 'cover',
                                      cursor: 'pointer',
                                      opacity: heroHoverShot === shotUrl ? 1 : 0.88,
                                      outline:
                                        heroHoverShot === shotUrl
                                          ? '1px solid #66c0f4'
                                          : '1px solid transparent',
                                    }}
                                  />
                                ))}
                              </div>

                              <div style={{ marginTop: 12, fontSize: 15, fontWeight: 500, color: '#fff' }}>
                                Şu an Mevcut
                              </div>
                              <div style={{ marginTop: 6, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                {(currentHero.genres ?? ['Aksiyon', 'RYO']).slice(0, 2).map((gn) => (
                                  <span
                                    key={gn}
                                    style={{
                                      fontSize: 10.5,
                                      padding: '2px 7px',
                                      background: 'rgba(255,255,255,0.1)',
                                      color: '#c6d4df',
                                      borderRadius: 2,
                                    }}
                                  >
                                    {gn}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <SteamPriceBadge
                                discount={currentHero.discount_percent}
                                original={currentHero.original_price}
                                price={currentHero.price_text}
                              />
                              <button
                                className="steam-btn steam-btn-blue"
                                style={{ padding: '5px 11px', fontSize: 12 }}
                                onClick={() => openStoreDetail(currentHero.id)}
                              >
                                Detayları Gör
                              </button>
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => setCarouselIdx((i) => (i + 1) % featuredList.length)}
                          style={{
                            position: 'absolute',
                            right: -34,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: '#8f98a0',
                            cursor: 'pointer',
                            padding: 6,
                          }}
                        >
                          <ArrowRight size={22} />
                        </button>

                        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
                          {featuredList.map((_, idx) => (
                            <span
                              key={idx}
                              onClick={() => setCarouselIdx(idx)}
                              style={{
                                width: 15,
                                height: 8,
                                borderRadius: 2,
                                cursor: 'pointer',
                                background:
                                  idx === carouselIdx % featuredList.length
                                    ? 'rgba(255,255,255,0.65)'
                                    : 'rgba(255,255,255,0.2)',
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* POPÜLER YENİ ÇIKANLAR 4-Column Grid (matching screenshot 2) */}
                  <section>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          letterSpacing: '0.07em',
                          color: '#ffffff',
                        }}
                      >
                        POPÜLER VE SİSTEMDE MEVCUT OYUNLAR
                      </span>
                      <button
                        className="steam-btn"
                        style={{
                          fontSize: 11,
                          padding: '3px 9px',
                          background: 'transparent',
                          border: '1px solid rgba(255,255,255,0.25)',
                          color: '#dcdedf',
                        }}
                        onClick={() => setStoreQuery('Aksiyon')}
                      >
                        TÜMÜNE GÖZ AT
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                      {storeGridItems.map((item) => (
                        <StorePopularCard
                          key={item.id}
                          item={item}
                          inLibrary={libraryIdsSet.has(item.id)}
                          onOpen={() => openStoreDetail(item.id)}
                        />
                      ))}
                    </div>
                  </section>

                  {/* KATEGORİLERE GÖZ AT */}
                  <section>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        letterSpacing: '0.07em',
                        color: '#ffffff',
                        marginBottom: 10,
                      }}
                    >
                      KATEGORİLERE GÖZ AT
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                      {[
                        { label: 'AKSİYON', q: 'Aksiyon', grad: 'linear-gradient(135deg, rgba(169,28,28,0.82), rgba(27,40,56,0.9))', id: '2050650' },
                        { label: 'RYO / RPG', q: 'RYO', grad: 'linear-gradient(135deg, rgba(29,78,216,0.82), rgba(27,40,56,0.9))', id: '1086940' },
                        { label: 'AÇIK DÜNYA', q: 'Açık Dünya', grad: 'linear-gradient(135deg, rgba(13,148,136,0.82), rgba(27,40,56,0.9))', id: '1174180' },
                        { label: 'HAYATTA KALMA', q: 'Hayatta Kalma', grad: 'linear-gradient(135deg, rgba(180,83,9,0.82), rgba(27,40,56,0.9))', id: '1623730' },
                      ].map((cat) => (
                        <div
                          key={cat.label}
                          onClick={() => setStoreQuery(cat.q)}
                          style={{
                            height: 104,
                            borderRadius: 2,
                            position: 'relative',
                            overflow: 'hidden',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                          }}
                        >
                          <img
                            src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${cat.id}/header.jpg`}
                            alt={cat.label}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              background: cat.grad,
                              display: 'flex',
                              alignItems: 'flex-end',
                              justifyContent: 'center',
                              paddingBottom: 12,
                              fontSize: 13,
                              fontWeight: 700,
                              letterSpacing: '0.08em',
                              color: '#fff',
                              textShadow: '0 2px 6px rgba(0,0,0,0.7)',
                            }}
                          >
                            {cat.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Sekmeli Liste + Sağ Önizleme */}
                  <section>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                      <button
                        onClick={() => setStoreListTab('new')}
                        style={{
                          padding: '6px 14px',
                          border: 'none',
                          borderRadius: '3px 3px 0 0',
                          cursor: 'pointer',
                          fontSize: 12.5,
                          fontWeight: 600,
                          background: storeListTab === 'new' ? '#1a2a3a' : 'transparent',
                          color: storeListTab === 'new' ? '#ffffff' : '#66c0f4',
                        }}
                      >
                        Yeni ve Popüler
                      </button>
                      <button
                        onClick={() => setStoreListTab('top')}
                        style={{
                          padding: '6px 14px',
                          border: 'none',
                          borderRadius: '3px 3px 0 0',
                          cursor: 'pointer',
                          fontSize: 12.5,
                          fontWeight: 600,
                          background: storeListTab === 'top' ? '#1a2a3a' : 'transparent',
                          color: storeListTab === 'top' ? '#ffffff' : '#66c0f4',
                        }}
                      >
                        Çok Satanlar
                      </button>
                    </div>

                    {(() => {
                      const rows = storeListTab === 'new' ? SYSTEM_CATALOG.slice(0, 10) : SYSTEM_CATALOG.slice(8, 18)
                      const preview = hoveredStoreRow ?? rows[0]
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: '620px 1fr', gap: 12 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            {rows.map((item) => (
                              <div
                                key={item.id}
                                className={`steam-tab-row ${preview?.id === item.id ? 'active' : ''}`}
                                onMouseEnter={() => setHoveredStoreRow(item)}
                                onClick={() => openStoreDetail(item.id)}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                                  <img
                                    src={item.header_image}
                                    alt={item.name}
                                    style={{ width: 152, height: 69, objectFit: 'cover', flexShrink: 0 }}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {item.name}
                                    </div>
                                    <div className="steam-row-sub" style={{ fontSize: 11, color: '#66c0f4', marginTop: 2 }}>
                                      {item.genres.slice(0, 2).join(', ')}
                                    </div>
                                  </div>
                                </div>
                                <div style={{ paddingRight: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <WindowsIcon size={12} />
                                  <SteamPriceBadge
                                    discount={item.discount_percent}
                                    original={item.original_price}
                                    price={item.price_text}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          {preview && (
                            <div
                              style={{
                                background: '#95bcd3',
                                color: '#10161e',
                                padding: 14,
                                borderRadius: 2,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                                alignSelf: 'start',
                              }}
                            >
                              <h3 style={{ fontSize: 17, fontWeight: 600 }}>{preview.name}</h3>
                              {getHeroShots(preview).slice(0, 3).map((s, idx) => (
                                <img
                                  key={idx}
                                  src={s}
                                  alt=""
                                  style={{ width: '100%', height: 115, objectFit: 'cover', borderRadius: 2 }}
                                />
                              ))}
                              <button
                                className="steam-btn steam-btn-blue"
                                onClick={() => openStoreDetail(preview.id)}
                              >
                                Detayları Gör
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })()}
                  </section>
                </>
              )}
            </div>
          </div>
        )}

        {/* STORE GAME DETAIL PAGE (matching screenshot 1) */}
        {tab === 'store' && selectedStoreGame && (
          <div className="scroll-area steam-store-bg" style={{ flex: 1, padding: '18px 24px' }}>
            <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 11.5, color: '#8f98a0', marginBottom: 4 }}>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedStoreGame(null)}
                    >
                      Tüm Oyunlar
                    </span>{' '}
                    &gt; {selectedStoreGame.genres[0] || 'Aksiyon'} &gt; {selectedStoreGame.name}
                  </div>
                  <h1 style={{ fontSize: 25, fontWeight: 500, color: '#ffffff', textTransform: 'uppercase' }}>
                    {selectedStoreGame.name}
                  </h1>
                </div>
                <button className="steam-btn" onClick={() => setSelectedStoreGame(null)}>
                  <ArrowLeft size={14} />
                  <span>Mağazaya Dön</span>
                </button>
              </div>

              <GameDetailView
                game={selectedStoreGame}
                busy={busy}
                onAddGame={() => handleAddGameById(selectedStoreGame.app_id, selectedStoreGame)}
                onRemoveGame={() => handleRemoveFromLibrary(selectedStoreGame.app_id)}
                onToggleDlc={(dlcId, en) => handleToggleDlc(selectedStoreGame.app_id, dlcId, en)}
                onLaunchUri={(uri) => callNopus('launch_steam_uri', { uri })}
              />
            </div>
          </div>
        )}

        {/* LIBRARY TAB (matching screenshot 3: Son Oynanlar + clean Tüm Oyunlar portrait covers) */}
        {tab === 'library' && (
          <>
            <aside
              style={{
                width: 268,
                background: '#171d25',
                borderRight: '1px solid rgba(255,255,255,0.06)',
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  padding: '8px 10px',
                  display: 'flex',
                  gap: 6,
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                <button
                  onClick={() => {
                    setSelectedLibAppId(null)
                    setSelectedLibDetail(null)
                  }}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 2,
                    border: 'none',
                    background: !selectedLibAppId ? '#3d4450' : '#252c36',
                    color: '#fff',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Home size={14} />
                  <span>Kütüphane Ana Sayfası</span>
                </button>
                <button
                  onClick={() => setShowAddModal(true)}
                  style={{
                    padding: '6px 9px',
                    borderRadius: 2,
                    border: 'none',
                    background: '#252c36',
                    color: '#66c0f4',
                    cursor: 'pointer',
                  }}
                  title="Oyun Ekle"
                >
                  <LayoutGrid size={14} />
                </button>
              </div>

              <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#8f98a0',
                    }}
                  />
                  <input
                    className="steam-input"
                    style={{ paddingLeft: 32, fontSize: 12 }}
                    placeholder="Oyun ara..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <MiniChip active={filter === 'all'} label="Tümü" onClick={() => setFilter('all')} />
                  <MiniChip
                    active={filter === 'installed'}
                    label="Yüklü"
                    onClick={() => setFilter('installed')}
                  />
                  <MiniChip
                    active={filter === 'has_dlc'}
                    label="DLC"
                    onClick={() => setFilter('has_dlc')}
                  />
                </div>
              </div>

              <div
                style={{
                  padding: '4px 12px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#8f98a0',
                  letterSpacing: '0.04em',
                }}
              >
                KATEGORİZE EDİLMEMİŞ ({combinedGames.length})
              </div>

              <div className="scroll-area" style={{ flex: 1, padding: '4px 6px' }}>
                {combinedGames.map((g) => (
                  <div
                    key={g.app_id}
                    onClick={() => openLibraryGame(g.app_id)}
                    style={{
                      padding: '5px 8px',
                      borderRadius: 2,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12.5,
                      background: selectedLibAppId === g.app_id ? '#2a475e' : 'transparent',
                      color: g.installed_on_system ? '#ffffff' : '#9da6af',
                    }}
                  >
                    <img
                      src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/capsule_sm_120.jpg`}
                      alt=""
                      style={{ width: 20, height: 15, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {g.name}
                    </span>
                    {g.installed_on_system && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 99,
                          background: '#a4d007',
                          flexShrink: 0,
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </aside>

            <main className="scroll-area" style={{ flex: 1, background: '#1e252e' }}>
              {!selectedLibAppId ? (
                <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
                  {/* Son Oynanlar Shelf (matching screenshot 3) */}
                  <section>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#dcdedf', marginBottom: 10 }}>
                      Son Oynanlar
                    </div>
                    <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 6 }}>
                      {combinedGames.slice(0, 7).map((g) => (
                        <div
                          key={g.app_id}
                          onClick={() => openLibraryGame(g.app_id)}
                          style={{
                            width: 142,
                            height: 212,
                            flexShrink: 0,
                            position: 'relative',
                            cursor: 'pointer',
                            borderRadius: 2,
                            overflow: 'hidden',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                          }}
                        >
                          <img
                            src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/library_600x900.jpg`}
                            alt={g.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            onError={(e) => {
                              const img = e.currentTarget as HTMLImageElement
                              if (!img.dataset.fallback) {
                                img.dataset.fallback = '1'
                                img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/header.jpg`
                              }
                            }}
                          />
                          {g.installed_on_system && (
                            <span
                              style={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                padding: '2px 6px',
                                borderRadius: 2,
                                fontSize: 9.5,
                                fontWeight: 700,
                                background: '#5c7e10',
                                color: '#fff',
                              }}
                            >
                              ✓ YÜKLÜ
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Tüm Oyunlar Clean Portrait Grid (NO clutter badges!) */}
                  <section>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 500, color: '#dcdedf' }}>
                        Tüm Oyunlar
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 12, color: '#8f98a0' }}>
                          {combinedGames.length} Oyun
                        </span>
                        <div style={{ display: 'flex', gap: 3 }}>
                          {(['sm', 'md', 'lg'] as const).map((sz) => (
                            <button
                              key={sz}
                              onClick={() => setLibCoverSize(sz)}
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 2,
                                border: 'none',
                                cursor: 'pointer',
                                fontSize: 10,
                                fontWeight: 700,
                                background: libCoverSize === sz ? '#1a9fff' : '#2b3542',
                                color: '#fff',
                              }}
                              title={`Kapak boyutu: ${sz.toUpperCase()}`}
                            >
                              {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          libCoverSize === 'sm'
                            ? 'repeat(auto-fill, minmax(106px, 1fr))'
                            : libCoverSize === 'md'
                              ? 'repeat(auto-fill, minmax(132px, 1fr))'
                              : 'repeat(auto-fill, minmax(168px, 1fr))',
                        gap: 12,
                      }}
                    >
                      {combinedGames.map((g) => (
                        <div
                          key={g.app_id}
                          className="steam-card"
                          onClick={() => openLibraryGame(g.app_id)}
                          style={{ overflow: 'hidden', position: 'relative', border: 'none' }}
                        >
                          <img
                            src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/library_600x900.jpg`}
                            alt={g.name}
                            style={{
                              width: '100%',
                              height: libCoverSize === 'sm' ? 158 : libCoverSize === 'md' ? 196 : 246,
                              objectFit: 'cover',
                              display: 'block',
                            }}
                            onError={(e) => {
                              const img = e.currentTarget as HTMLImageElement
                              if (!img.dataset.fallback) {
                                img.dataset.fallback = '1'
                                img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/header.jpg`
                              }
                            }}
                          />
                          {g.installed_on_system && (
                            <span
                              style={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                padding: '2px 6px',
                                borderRadius: 2,
                                fontSize: 9.5,
                                fontWeight: 700,
                                background: '#5c7e10',
                                color: '#fff',
                              }}
                            >
                              ✓ YÜKLÜ
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ position: 'relative', height: 260, background: '#0e141b', overflow: 'hidden' }}>
                    <img
                      src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${selectedLibAppId}/library_hero.jpg`}
                      alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement
                        if (!img.dataset.fallback) {
                          img.dataset.fallback = '1'
                          img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${selectedLibAppId}/header.jpg`
                        }
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background:
                          'linear-gradient(180deg, rgba(27,40,56,0.15) 0%, rgba(27,40,56,0.92) 95%)',
                      }}
                    />
                    <div style={{ position: 'absolute', bottom: 20, left: 26, right: 26 }}>
                      <h1 style={{ fontSize: 30, fontWeight: 700, color: '#fff', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
                        {selectedLibDetail?.name ?? resolvedNames[selectedLibAppId] ?? `Steam App #${selectedLibAppId}`}
                      </h1>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px 26px',
                      background: 'rgba(14, 20, 27, 0.72)',
                      borderBottom: '1px solid rgba(255,255,255,0.06)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <button
                          className="steam-btn steam-btn-green"
                          style={{ padding: '9px 26px', fontSize: 14 }}
                          onClick={async () => {
                            const res = await callNopus<ActionResult>('launch_game', {
                              steam_path: steamPath,
                              app_id: selectedLibAppId,
                            })
                            notify(res.ok, res.message)
                          }}
                        >
                          <Play size={16} />
                          <span>OYNA</span>
                        </button>

                        <button
                          className="steam-btn"
                          onClick={async () => {
                            const res = await callNopus<ActionResult>('open_folder', {
                              folder_path: selectedLibDetail?.install_dir || data?.games_dir || '',
                            })
                            if (!res.ok) notify(false, res.message)
                          }}
                        >
                          <FolderOpen size={14} />
                          <span>Klasörü Aç</span>
                        </button>

                        <button
                          className="steam-btn"
                          disabled={busy === `add_${selectedLibAppId}`}
                          onClick={() => handleAddGameById(selectedLibAppId, selectedLibDetail)}
                        >
                          <RefreshCw size={14} />
                          <span>Yeniden Kur</span>
                        </button>

                        <button
                          className="steam-btn steam-btn-danger"
                          onClick={() => handleRemoveFromLibrary(selectedLibAppId)}
                        >
                          <Trash2 size={14} />
                          <span>Kütüphaneden Kaldır</span>
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        className="steam-input"
                        style={{ flex: 1, minWidth: 260, fontSize: 12, padding: '6px 10px' }}
                        placeholder="Yerel oyun .exe yolu (ör: C:\Games\Cyberpunk\bin\x64\Cyberpunk2077.exe)"
                        value={exeInput}
                        onChange={(e) => setExeInput(e.target.value)}
                      />
                      <button
                        className="steam-btn steam-btn-blue"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={async () => {
                          const res = await callNopus<ActionResult>('set_game_exe', {
                            app_id: selectedLibAppId,
                            exe_path: exeInput,
                          })
                          notify(res.ok, res.message)
                          if (res.ok) {
                            await refreshState()
                            await openLibraryGame(selectedLibAppId)
                          }
                        }}
                      >
                        <Gamepad2 size={13} />
                        <span>Oyun Dosyası (.exe) Bağla</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: 24 }}>
                    {selectedLibDetail ? (
                      <GameDetailView
                        game={selectedLibDetail}
                        busy={busy}
                        onAddGame={() => handleAddGameById(selectedLibDetail.app_id, selectedLibDetail)}
                        onRemoveGame={() => handleRemoveFromLibrary(selectedLibDetail.app_id)}
                        onToggleDlc={(dlcId, en) =>
                          handleToggleDlc(selectedLibDetail.app_id, dlcId, en)
                        }
                        onLaunchUri={(uri) => callNopus('launch_steam_uri', { uri })}
                      />
                    ) : (
                      <div className="steam-panel" style={{ padding: 24 }}>
                        Oyun detayları yükleniyor...
                      </div>
                    )}
                  </div>
                </div>
              )}
            </main>
          </>
        )}

        {/* STEAM PROFILE & FRIENDS TAB */}
        {tab === 'profile' && (
          <div className="scroll-area steam-store-bg" style={{ flex: 1, padding: '24px 28px' }}>
            <div style={{ maxWidth: 940, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Profile Header Card */}
              <div
                className="steam-panel"
                style={{
                  padding: 22,
                  background: 'linear-gradient(135deg, rgba(35, 53, 73, 0.9), rgba(16, 24, 34, 0.95))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 18,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 3,
                      border: '2px solid #66c0f4',
                      background: '#171d25',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={personaName}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <img src={nopusLogo} alt="Avatar" style={{ width: 64, height: 64 }} />
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <h1 style={{ fontSize: 24, fontWeight: 600, color: '#fff' }}>
                      {profile?.ok ? personaName : 'Steam Hesabı Algılanmadı'}
                    </h1>
                    <div style={{ fontSize: 13, color: profile?.ok ? '#66c0f4' : '#8f98a0' }}>
                      {profile?.ok ? 'Çevrimiçi' : 'Yerel Steam oturumu bekleniyor'}
                    </div>
                    {profile?.ok ? (
                      <>
                        <div style={{ fontSize: 12, color: '#8f98a0' }}>
                          Hesap Açılış Tarihi:{' '}
                          <strong style={{ color: '#dcdedf' }}>
                            {profile.member_since || 'Gizli / Bilinmiyor'}
                          </strong>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#8f98a0' }}>
                          SteamID: {profile.steam_id}
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 12, color: '#8f98a0', maxWidth: 460 }}>
                        Windows üzerinde Steam kurulu ve giriş yapılmış olduğunda hesap adınız,
                        açılış tarihiniz ve arkadaş listeniz otomatik olarak Steam&apos;den çekilir.
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 11, color: '#8f98a0' }}>OYUNLAR</div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: '#66c0f4', marginTop: 4 }}>
                      {combinedGames.length}
                    </div>
                  </div>
                  <button
                    className="steam-btn steam-btn-blue"
                    onClick={async () => {
                      const p = await callNopus<SteamProfile>('get_steam_profile', {
                        steam_path: steamPath,
                      })
                      setProfile(p)
                      notify(p.ok, p.ok ? 'Steam profili güncellendi.' : 'Yerel Steam hesabı algılanamadı.')
                    }}
                  >
                    <RefreshCw size={14} />
                    <span>Steam&apos;i Tara</span>
                  </button>
                </div>
              </div>

              {/* Friends & Recent Activity */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 18 }}>
                <div className="steam-panel" style={{ padding: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 12 }}>
                    Son Aktiviteler
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {combinedGames.slice(0, 4).map((g) => (
                      <div
                        key={g.app_id}
                        onClick={() => {
                          setTab('library')
                          openLibraryGame(g.app_id)
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: 10,
                          background: '#16202d',
                          borderRadius: 3,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <img
                            src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/header.jpg`}
                            alt={g.name}
                            style={{ width: 110, height: 52, objectFit: 'cover', borderRadius: 2 }}
                          />
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#fff' }}>{g.name}</div>
                            <div style={{ fontSize: 11.5, color: '#8f98a0' }}>
                              {g.installed_on_system ? 'Bilgisayarda Yüklü' : 'Kütüphanede'}
                            </div>
                          </div>
                        </div>
                        <Award size={16} color="#66c0f4" />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="steam-panel" style={{ padding: 16 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      color: '#fff',
                      marginBottom: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Users size={16} color="#66c0f4" />
                    <span>Arkadaşlar ({profile?.friends?.length ?? 0})</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(profile?.friends?.length ?? 0) === 0 ? (
                      <div style={{ fontSize: 12, color: '#8f98a0', lineHeight: 1.5 }}>
                        {profile?.ok
                          ? 'Arkadaş listesi gizli veya boş.'
                          : 'Steam kurulu olmadığı veya oturum algılanamadığı için arkadaş listesi çekilemedi.'}
                      </div>
                    ) : (
                      (profile?.friends ?? []).map((fr) => (
                      <div
                        key={fr.name}
                        style={{
                          padding: '8px 10px',
                          background: '#16202d',
                          borderRadius: 3,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: fr.in_game ? '#a4d007' : fr.status === 'Çevrimiçi' ? '#66c0f4' : '#8f98a0',
                            }}
                          >
                            {fr.name}
                          </div>
                          <div style={{ fontSize: 11, color: '#8f98a0' }}>
                            {fr.in_game ? `Oyunda: ${fr.in_game}` : fr.status}
                          </div>
                        </div>
                        <MessageSquare size={14} color="#8f98a0" />
                      </div>
                    )))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {tab === 'settings' && (
          <div className="scroll-area" style={{ flex: 1, padding: '22px 28px' }}>
            <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#fff' }}>Ayarlar ve Nopus Altyapısı</h2>

              <div className="steam-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FolderOpen size={16} color="#66c0f4" />
                  <span>Steam Dizini & Nopus Çekirdek Durumu</span>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    className="steam-input"
                    value={steamPath}
                    onChange={(e) => setSteamPath(e.target.value)}
                    placeholder="C:\Program Files (x86)\Steam"
                  />
                  <button className="steam-btn" onClick={() => refreshState(steamPath)}>
                    Doğrula
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                  <StatusPill label="NopusEngine v4.0 DB" ok={Boolean(data?.infra.core_dll_present)} />
                  <StatusPill label="DLL / Sistem Temiz" ok={Boolean(data?.infra.dwmapi_present && data?.infra.xinput_present)} />
                  <StatusPill label="Nopus Oyun Klasörü" ok={Boolean(data?.infra.lua_dir_present)} />
                  <StatusPill label={`DepotKeys (${data?.depotkeys_count ?? 0})`} ok={(data?.depotkeys_count ?? 0) > 0} />
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    className="steam-btn steam-btn-blue"
                    disabled={busy === 'infra'}
                    onClick={handleInstallInfra}
                  >
                    <Wrench size={15} />
                    <span>{busy === 'infra' ? 'Kuruluyor...' : 'Altyapıyı Yeniden Kur'}</span>
                  </button>
                  <button
                    className="steam-btn"
                    onClick={() =>
                      callNopus<ActionResult>('open_folder', { folder_path: data?.games_dir || '' })
                    }
                  >
                    <FolderOpen size={15} />
                    <span>Oyun Klasörünü Aç</span>
                  </button>
                  <button
                    className="steam-btn"
                    disabled={busy === 'steam'}
                    onClick={handleRestartSteam}
                  >
                    <RotateCcw size={15} />
                    <span>{busy === 'steam' ? 'Başlatılıyor...' : "Steam'i Yeniden Başlat"}</span>
                  </button>
                  <button
                    className="steam-btn"
                    disabled={busy === 'depotkeys'}
                    onClick={handleSyncDepotKeys}
                  >
                    <RefreshCw size={15} />
                    <span>{busy === 'depotkeys' ? 'Güncelleniyor...' : 'Veritabanını Güncelle'}</span>
                  </button>
                  <button className="steam-btn" onClick={() => setShowIntro(true)}>
                    <Film size={15} />
                    <span>Açılış Animasyonunu İzle</span>
                  </button>
                </div>
              </div>

              <div
                className="steam-panel"
                style={{
                  padding: 16,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img src={nopusLogo} alt="Nopus" style={{ width: 42, height: 42, borderRadius: 6 }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#fff' }}>
                      Yapımcılar: Guestiyy
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--steam-text-muted)' }}>
                      NopusLauncher • Açık Kaynak Steam Başlatıcı
                    </div>
                  </div>
                </div>

                <button
                  className="steam-btn"
                  onClick={() => windowControl('open_url', { url: 'https://github.com/Samettr08' })}
                >
                  <GitHubLogo size={17} />
                  <span>GitHub (Samettr08)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Steam Client Bottom Status Bar (matching screenshots 1, 2, 3) */}
      <footer
        style={{
          height: 28,
          padding: '0 14px',
          background: '#171d25',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 11.5,
          color: 'var(--steam-text-muted)',
          flexShrink: 0,
        }}
      >
        <div
          style={{ cursor: 'pointer', color: '#dcdedf', display: 'flex', alignItems: 'center', gap: 5 }}
          onClick={() => setShowAddModal(true)}
        >
          <PlusCircle size={13} color="#66c0f4" />
          <span>Oyun Ekle</span>
        </div>

        <div
          style={{ cursor: 'pointer' }}
          onClick={() => callNopus('launch_steam_uri', { uri: 'steam://open/downloads' })}
        >
          İndirmeleri Yönet
        </div>

        <div
          style={{ cursor: 'pointer', color: '#dcdedf', display: 'flex', alignItems: 'center', gap: 6 }}
          onClick={() => setShowFriendsDrawer((v) => !v)}
        >
          <Users size={13} color="#66c0f4" />
          <span>Arkadaşlar ve Sohbet</span>
        </div>
      </footer>

      {/* Friends Drawer */}
      {showFriendsDrawer && (
        <div
          className="steam-panel"
          style={{
            position: 'fixed',
            right: 12,
            bottom: 34,
            width: 270,
            background: '#1b222c',
            border: '1px solid rgba(255,255,255,0.12)',
            zIndex: 850,
            boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              background: '#171d25',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: '#66c0f4' }}>
              Arkadaşlar ({personaName})
            </span>
            <X
              size={14}
              style={{ cursor: 'pointer', color: '#8f98a0' }}
              onClick={() => setShowFriendsDrawer(false)}
            />
          </div>
          <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(profile?.friends?.length ?? 0) === 0 ? (
              <div style={{ fontSize: 12, color: '#8f98a0', lineHeight: 1.45 }}>
                {profile?.ok
                  ? 'Arkadaş listesi gizli veya boş.'
                  : 'Steam kurulu olmadığı için arkadaş listesi çekilemedi.'}
              </div>
            ) : (
              (profile?.friends ?? []).map((fr) => (
                <div key={fr.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <div>
                    <div style={{ color: fr.in_game ? '#a4d007' : fr.status === 'Çevrimiçi' ? '#66c0f4' : '#8f98a0', fontWeight: 600 }}>
                      {fr.name}
                    </div>
                    <div style={{ fontSize: 10.5, color: '#8f98a0' }}>
                      {fr.in_game ? `Oyunda: ${fr.in_game}` : fr.status}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Add Game Modal (Manuel Ekle + Drag & Drop .lua) */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 900,
            background: 'rgba(8, 12, 18, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="steam-panel"
            style={{
              width: '100%',
              maxWidth: 640,
              background: '#1b2838',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: 17, fontWeight: 600, color: '#fff' }}>
                Oyun Ekle (Manuel / Sürükle & Bırak)
              </h3>
              <button
                className="steam-btn"
                style={{ padding: 5, background: 'transparent' }}
                onClick={() => setShowAddModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                handleImportLuaFiles(e.dataTransfer.files)
              }}
              style={{
                border: dragActive ? '2px dashed #66c0f4' : '2px dashed rgba(255,255,255,0.2)',
                background: dragActive ? 'rgba(102, 192, 244, 0.12)' : '#121a24',
                borderRadius: 4,
                padding: '18px 14px',
                textAlign: 'center',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Upload size={22} color="#66c0f4" />
              <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>
                .lua Dosyasını Buraya Sürükle & Bırak
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--steam-text-muted)' }}>
                veya dosya seçmek için tıklayın
              </div>
              <input
                type="file"
                accept=".lua"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => handleImportLuaFiles(e.target.files)}
              />
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#dcdedf' }}>
                Manuel Oyun Adıyla Ekle
              </div>
              <input
                className="steam-input"
                placeholder="Oyun adı veya AppID yazın (ör: Cyberpunk, 1091500)..."
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
              />

              {/^\d{2,10}$/.test(addSearch.trim()) && (
                <button
                  className="steam-btn steam-btn-blue"
                  disabled={busy === `add_${addSearch.trim()}`}
                  onClick={() => handleAddGameById(addSearch.trim())}
                >
                  <Plus size={14} />
                  <span>AppID #{addSearch.trim()} ile Direkt Kütüphaneye Ekle</span>
                </button>
              )}

              {addSearchResults.length > 0 && (
                <div className="scroll-area" style={{ maxHeight: 240, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {addSearchResults.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: 8,
                        background: '#16202d',
                        borderRadius: 3,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img
                          src={item.header_image}
                          alt={item.name}
                          style={{ width: 88, height: 41, objectFit: 'cover', borderRadius: 2 }}
                        />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>{item.name}</div>
                          <div style={{ fontSize: 11, color: item.in_depotkeys ? '#66c0f4' : '#8f98a0' }}>
                            {item.in_depotkeys ? 'Sistemde Mevcut' : item.price_text}
                          </div>
                        </div>
                      </div>
                      <button
                        className="steam-btn steam-btn-blue"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        disabled={busy === `add_${item.id}`}
                        onClick={() => handleAddGameById(item.id)}
                      >
                        <Plus size={13} />
                        <span>Kütüphaneye Ekle</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 42,
            right: 20,
            padding: '10px 16px',
            borderRadius: 4,
            background: toast.ok ? '#264415' : '#5e1717',
            border: toast.ok ? '1px solid #75b022' : '1px solid #ef4444',
            color: '#fff',
            fontSize: 13,
            zIndex: 1000,
          }}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}

function StorePopularCard({
  item,
  inLibrary,
  onOpen,
}: {
  item: StoreCapsule
  inLibrary: boolean
  onOpen: () => void
}) {
  return (
    <div
      className="steam-card"
      onClick={onOpen}
      style={{ position: 'relative', overflow: 'hidden', background: '#16202d' }}
    >
      <div style={{ position: 'relative' }}>
        <img
          src={item.header_image}
          alt={item.name}
          style={{ width: '100%', height: 108, objectFit: 'cover', display: 'block' }}
        />
        {inLibrary ? (
          <span
            style={{
              position: 'absolute',
              top: 6,
              right: 6,
              background: '#1976d2',
              color: '#fff',
              fontSize: 9.5,
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: 2,
            }}
          >
            KÜTÜPHANEDE
          </span>
        ) : (
          item.in_depotkeys && (
            <span
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                background: '#4c6b22',
                color: '#beee11',
                fontSize: 9.5,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 2,
              }}
            >
              MEVCUT
            </span>
          )
        )}
      </div>
      <div
        style={{
          padding: '7px 8px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#1a2634',
        }}
      >
        <SteamPriceBadge
          discount={item.discount_percent}
          original={item.original_price}
          price={item.price_text}
        />
        <span style={{ color: '#8f98a0' }}>
          <WindowsIcon size={11} />
        </span>
      </div>
    </div>
  )
}

function SteamPriceBadge({
  discount,
  original,
  price,
}: {
  discount: number
  original?: string
  price: string
}) {
  if (discount > 0) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', height: 22 }}>
        <span
          style={{
            background: '#4c6b22',
            color: '#beee11',
            fontSize: 11.5,
            fontWeight: 700,
            padding: '0 5px',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          -{discount}%
        </span>
        <div
          style={{
            background: '#344654',
            padding: '0 6px',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          {original && (
            <span style={{ fontSize: 10.5, color: '#738895', textDecoration: 'line-through' }}>
              {original}
            </span>
          )}
          <span style={{ fontSize: 11.5, color: '#beee11', fontWeight: 600 }}>{price}</span>
        </div>
      </div>
    )
  }
  return <span style={{ fontSize: 12, color: '#acdbf5', fontWeight: 600 }}>{price}</span>
}

function MenuLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <span
      onClick={onClick}
      style={{ cursor: 'pointer' }}
      onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
      onMouseLeave={(e) => (e.currentTarget.style.color = '#9aa4ad')}
    >
      {label}
    </span>
  )
}

function GameDetailView({
  game,
  busy,
  onAddGame,
  onRemoveGame,
  onToggleDlc,
  onLaunchUri,
}: {
  game: SteamAppLookup
  busy: string | null
  onAddGame: () => void
  onRemoveGame: () => void
  onToggleDlc: (dlcId: string, enable: boolean) => void
  onLaunchUri: (uri: string) => void
}) {
  const trailer = game.movies?.[0]
  const [activeMedia, setActiveMedia] = useState<'trailer' | string>(
    trailer?.mp4_url || trailer?.webm_url ? 'trailer' : game.screenshots?.[0] || game.header_image
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.65fr 1fr',
          gap: 16,
          background: '#0f1822',
          padding: 14,
          borderRadius: 3,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: '#000', borderRadius: 2, overflow: 'hidden', height: 295 }}>
            {activeMedia === 'trailer' && (trailer?.mp4_url || trailer?.webm_url) ? (
              <video
                src={trailer.mp4_url || trailer.webm_url}
                poster={trailer.thumbnail}
                controls
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <img
                src={activeMedia || game.header_image}
                alt={game.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )}
          </div>

          <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
            {trailer && (trailer.mp4_url || trailer.webm_url) && (
              <div
                onClick={() => setActiveMedia('trailer')}
                style={{
                  width: 96,
                  height: 54,
                  position: 'relative',
                  cursor: 'pointer',
                  border: activeMedia === 'trailer' ? '2px solid #66c0f4' : '1px solid #333',
                  flexShrink: 0,
                }}
              >
                <img
                  src={trailer.thumbnail || game.header_image}
                  alt="Fragman"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <Film size={16} color="#fff" style={{ position: 'absolute', bottom: 4, right: 4 }} />
              </div>
            )}
            {(game.screenshots ?? []).map((shot, idx) => (
              <img
                key={idx}
                src={shot}
                alt=""
                onClick={() => setActiveMedia(shot)}
                style={{
                  width: 96,
                  height: 54,
                  objectFit: 'cover',
                  cursor: 'pointer',
                  border: activeMedia === shot ? '2px solid #66c0f4' : '1px solid #333',
                  flexShrink: 0,
                }}
              />
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {game.header_image && (
            <img src={game.header_image} alt={game.name} style={{ width: '100%', borderRadius: 2 }} />
          )}
          <p style={{ fontSize: 12.5, color: '#c6d4df', lineHeight: 1.45 }}>
            {game.short_description || 'Steam Store açıklaması bulunmuyor.'}
          </p>
          <div style={{ fontSize: 12, color: 'var(--steam-text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {game.developers.length > 0 && (
              <div>
                GELİŞTİRİCİ: <span style={{ color: '#66c0f4' }}>{game.developers.join(', ')}</span>
              </div>
            )}
            {game.release_date && (
              <div>
                ÇIKIŞ TARİHİ: <span style={{ color: '#c6d4df' }}>{game.release_date}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Steam Purchase / Action Box (matching screenshot 1) */}
      <div
        style={{
          background: 'linear-gradient(90deg, #2d3d4e 0%, #243240 100%)',
          padding: '16px 18px',
          borderRadius: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 500, color: '#fff' }}>
          {game.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: '#8f98a0', marginRight: 4 }}>
            <WindowsIcon size={15} />
          </span>
          <span
            style={{
              background: '#000',
              color: '#c6d4df',
              padding: '6px 10px',
              fontSize: 12.5,
              borderRadius: 2,
            }}
          >
            {game.price_text || '$29.99'}
          </span>
          <button
            className="steam-btn steam-btn-green"
            onClick={() => onLaunchUri(`steam://install/${game.app_id}`)}
          >
            <Download size={14} />
            <span>İndir</span>
          </button>
          {game.in_lua ? (
            <>
              <button
                className="steam-btn steam-btn-blue"
                disabled={busy === `add_${game.app_id}`}
                onClick={onAddGame}
              >
                <RefreshCw size={13} />
                <span>Yeniden Kur</span>
              </button>
              <button
                className="steam-btn steam-btn-danger"
                disabled={busy === `rm_${game.app_id}`}
                onClick={onRemoveGame}
              >
                <Trash2 size={13} />
                <span>Kütüphaneden Kaldır</span>
              </button>
            </>
          ) : (
            <button
              className="steam-btn steam-btn-blue"
              disabled={busy === `add_${game.app_id}`}
              onClick={onAddGame}
            >
              <Gamepad2 size={14} />
              <span>Kütüphaneye Ekle</span>
            </button>
          )}
        </div>
      </div>

      {/* Clean Steam-style DLC List */}
      <div className="steam-panel" style={{ padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 10 }}>
          İndirilebilir İçerik (DLC)
        </div>
        {game.dlc_ids.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--steam-text-muted)' }}>
            Bu oyun için DLC bulunamadı.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {game.dlc_ids.map((dlc) => (
              <div
                key={dlc.app_id}
                style={{
                  padding: '6px 10px',
                  background: '#16202d',
                  border: '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 3,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <img
                    src={dlc.header_image}
                    alt={dlc.name}
                    style={{ width: 76, height: 35, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                    }}
                  />
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: '#dcdedf',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {dlc.name}
                  </span>
                </div>
                {dlc.has_key ? (
                  <button
                    className={dlc.enabled_in_lua ? 'steam-btn steam-btn-danger' : 'steam-btn steam-btn-blue'}
                    style={{ padding: '4px 10px', fontSize: 11.5, flexShrink: 0 }}
                    disabled={busy === `dlc_${dlc.app_id}`}
                    onClick={() => onToggleDlc(dlc.app_id, !dlc.enabled_in_lua)}
                  >
                    {dlc.enabled_in_lua ? 'Çıkar' : 'Ekle'}
                  </button>
                ) : (
                  <span style={{ fontSize: 11, color: '#8f98a0', flexShrink: 0 }}>Mevcut Değil</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* System Requirements */}
      {(game.pc_requirements.minimum || game.pc_requirements.recommended) && (
        <div className="steam-panel" style={{ padding: 16 }}>
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: '#fff',
              marginBottom: 10,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Cpu size={16} color="#66c0f4" />
            <span>SİSTEM GEREKSİNİMLERİ</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div style={{ background: '#121a24', padding: 12, borderRadius: 3 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#66c0f4', marginBottom: 6 }}>
                MİNİMUM
              </div>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  color: '#c6d4df',
                  lineHeight: 1.5,
                }}
              >
                {game.pc_requirements.minimum || 'Bilgi yok'}
              </pre>
            </div>
            <div style={{ background: '#121a24', padding: 12, borderRadius: 3 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#a4d007', marginBottom: 6 }}>
                ÖNERİLEN
              </div>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  color: '#c6d4df',
                  lineHeight: 1.5,
                }}
              >
                {game.pc_requirements.recommended || 'Bilgi yok'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SteamNavTab({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        background: 'transparent',
        border: 'none',
        borderBottom: active ? '3px solid #1a9fff' : '3px solid transparent',
        color: active ? '#1a9fff' : '#dcdedf',
        fontSize: 14,
        fontWeight: 600,
        letterSpacing: '0.03em',
        cursor: 'pointer',
        padding: '0 2px',
      }}
    >
      {label}
    </button>
  )
}

function MiniChip({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '3px 8px',
        fontSize: 11,
        borderRadius: 2,
        border: 'none',
        cursor: 'pointer',
        background: active ? '#1a9fff' : '#233142',
        color: active ? '#fff' : '#b8c4d0',
      }}
    >
      {label}
    </button>
  )
}

function StatusPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '4px 10px',
        borderRadius: 2,
        background: ok ? 'rgba(117, 176, 34, 0.16)' : 'rgba(239, 68, 68, 0.16)',
        border: ok ? '1px solid #75b022' : '1px solid #ef4444',
      }}
    >
      {ok ? <CheckCircle2 size={12} color="#a4d007" /> : <XCircle size={12} color="#f87171" />}
      <span>{label}</span>
    </span>
  )
}
