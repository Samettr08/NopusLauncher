import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Gamepad2,
  Home,
  LayoutGrid,
  Maximize2,
  Minus,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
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
}

interface InitPayload {
  cache_dir: string
  depotkeys_count: number
  infra: InfraStatus
  installed_games: InstalledGame[]
  lua_games: LuaGameEntry[]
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

type TabKey = 'store' | 'library' | 'settings'
type LibFilter = 'all' | 'in_system' | 'has_dlc' | 'installed'
type StoreListTab = 'new_releases' | 'top_sellers' | 'in_system'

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
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/page_bg_generated_v6b.jpg`,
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
  const [store, setStore] = useState<StoreFeaturedPayload | null>(null)
  const [carouselIdx, setCarouselIdx] = useState(0)
  const [heroHoverShot, setHeroHoverShot] = useState<string | null>(null)
  const [storeListTab, setStoreListTab] = useState<StoreListTab>('new_releases')
  const [hoveredStoreRow, setHoveredStoreRow] = useState<StoreCapsule | null>(null)

  const [storeQuery, setStoreQuery] = useState('')
  const [storeResults, setStoreResults] = useState<StoreCapsule[] | null>(null)

  const [selectedStoreGame, setSelectedStoreGame] = useState<SteamAppLookup | null>(null)
  const [selectedLibAppId, setSelectedLibAppId] = useState<string | null>(null)
  const [selectedLibDetail, setSelectedLibDetail] = useState<SteamAppLookup | null>(null)

  const [resolvedNames, setResolvedNames] = useState<Record<string, string>>({})

  const [showAddModal, setShowAddModal] = useState(false)
  const [addSearch, setAddSearch] = useState('')
  const [addSearchResults, setAddSearchResults] = useState<StoreCapsule[]>([])
  const [dragActive, setDragActive] = useState(false)

  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)

  const closeIntro = () => {
    localStorage.setItem('nopus_intro_seen_v2', '1')
    setShowIntro(false)
  }

  const notify = (ok: boolean, text: string) => {
    setToast({ ok, text })
    setTimeout(() => setToast(null), 4000)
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
      if (s) {
        setStore(s)
        if (s.new_releases?.[0]) {
          setHoveredStoreRow(s.new_releases[0])
        }
      }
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
        name: inst?.name || resolvedNames[appId] || `Steam App #${appId}`,
        installed_on_system: Boolean(inst),
        in_system: Boolean(lua?.in_depotkeys || inst),
        in_lua: Boolean(lua),
        depot_count: lua?.depot_count ?? 0,
        size_gb: inst ? (inst.size_on_disk / 1_073_741_824).toFixed(1) : null,
      }
    })

    return items.filter((item) => {
      const q = search.trim().toLowerCase()
      if (q && !item.name.toLowerCase().includes(q) && !item.app_id.includes(q)) {
        return false
      }
      if (filter === 'in_system') return item.in_system
      if (filter === 'installed') return item.installed_on_system
      if (filter === 'has_dlc') return item.depot_count > 1
      return true
    })
  }, [data, resolvedNames, search, filter])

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
  const activeTabRows =
    storeListTab === 'new_releases'
      ? store?.new_releases ?? SYSTEM_CATALOG.slice(2, 12)
      : storeListTab === 'top_sellers'
        ? store?.top_sellers ?? SYSTEM_CATALOG.slice(0, 10)
        : SYSTEM_CATALOG
  const previewRow = hoveredStoreRow ?? activeTabRows[0] ?? null
  const previewShots = previewRow ? getHeroShots(previewRow) : []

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
        <div
          style={{
            height: 26,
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
              <img src={nopusLogo} alt="NopusV3" style={{ width: 15, height: 15, borderRadius: 3 }} />
              <span style={{ fontWeight: 700, color: '#dcdedf' }}>Nopus</span>
            </div>
            <MenuLink label="Görünüm" onClick={() => setTab('store')} />
            <MenuLink label="Kütüphane" onClick={() => setTab('library')} />
            <MenuLink label="Oyunlar" onClick={() => setShowAddModal(true)} />
            <MenuLink label="Yardım" onClick={() => setTab('settings')} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              className="steam-btn"
              style={{ padding: '2px 8px', fontSize: 11, background: 'rgba(102, 192, 244, 0.12)' }}
              onClick={handleFixAll}
              disabled={busy === 'fix'}
              title="Altyapıyı Onar ve Steam'i Yeniden Başlat (Fix)"
            >
              <Wrench size={12} />
              <span>{busy === 'fix' ? '...' : 'Fix'}</span>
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

        <div
          style={{
            height: 42,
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

          <nav style={{ display: 'flex', gap: 24, height: '100%' }}>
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
              active={tab === 'settings'}
              label="AYARLAR"
              onClick={() => setTab('settings')}
            />
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {/* STORE TAB */}
        {tab === 'store' && !selectedStoreGame && (
          <div className="scroll-area steam-store-bg" style={{ flex: 1, padding: '16px 24px' }}>
            <div style={{ maxWidth: 1180, margin: '0 auto', display: 'flex', gap: 22 }}>
              {/* Left Discovery Sidebar */}
              <aside
                style={{
                  width: 190,
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 18,
                  paddingTop: 6,
                }}
              >
                <StoreSideGroup
                  title="ÖNERİLENLER"
                  items={[
                    { label: 'Öne Çıkanlar', onClick: () => setStoreQuery('') },
                    {
                      label: 'Sistemde Mevcut (18+)',
                      onClick: () => {
                        setStoreQuery('')
                        setStoreListTab('in_system')
                      },
                    },
                    {
                      label: 'Çok Satanlar',
                      onClick: () => {
                        setStoreQuery('')
                        setStoreListTab('top_sellers')
                      },
                    },
                    {
                      label: 'Yeni Çıkanlar',
                      onClick: () => {
                        setStoreQuery('')
                        setStoreListTab('new_releases')
                      },
                    },
                  ]}
                />
                <StoreSideGroup
                  title="TÜRLERE GÖZ AT"
                  items={[
                    { label: 'Aksiyon', onClick: () => setStoreQuery('Aksiyon') },
                    { label: 'RYO / RPG', onClick: () => setStoreQuery('RYO') },
                    { label: 'Açık Dünya', onClick: () => setStoreQuery('Açık Dünya') },
                    { label: 'Hayatta Kalma', onClick: () => setStoreQuery('Hayatta Kalma') },
                    { label: 'Simülasyon', onClick: () => setStoreQuery('Simülasyon') },
                    { label: 'Souls-like', onClick: () => setStoreQuery('Souls') },
                  ]}
                />
              </aside>

              {/* Centered 940px Authentic Steam Store Column */}
              <div style={{ width: '100%', maxWidth: 940, display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* Blue Steam Store Sub-Navbar */}
                <div
                  className="steam-store-subnav"
                  style={{
                    height: 36,
                    padding: '0 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', gap: 18, fontSize: 12.5, fontWeight: 600, color: '#e5e5e5' }}>
                    <span style={{ cursor: 'pointer' }} onClick={() => setStoreQuery('')}>
                      Mağazanız
                    </span>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setStoreQuery('')
                        setStoreListTab('new_releases')
                      }}
                    >
                      Yeni ve Kayda Değer
                    </span>
                    <span
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setStoreQuery('')
                        setStoreListTab('in_system')
                      }}
                    >
                      Sistemde Mevcut
                    </span>
                    <span style={{ cursor: 'pointer' }} onClick={() => setShowAddModal(true)}>
                      Oyun Ekle
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', width: 230 }}>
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
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {storeResults.map((item) => (
                        <div
                          key={item.id}
                          className="steam-tab-row"
                          onClick={() => openStoreDetail(item.id)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <img
                              src={item.header_image}
                              alt={item.name}
                              style={{ width: 164, height: 69, objectFit: 'cover' }}
                            />
                            <div>
                              <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                              <div className="steam-row-sub" style={{ fontSize: 11.5, color: '#66c0f4' }}>
                                {item.in_depotkeys ? 'Sistemde Mevcut' : 'Steam Mağaza'}
                              </div>
                            </div>
                          </div>
                          <div style={{ paddingRight: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
                            <WindowsIcon size={13} />
                            <SteamPriceBadge
                              discount={item.discount_percent}
                              original={item.original_price}
                              price={item.price_text}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : (
                  <>
                    {/* Hero Carousel (616px + 324px) with 4 DIFFERENT hover-interactive screenshots */}
                    <section>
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
                        <>
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '616px 324px',
                              background: '#0b141e',
                              boxShadow: '0 6px 22px rgba(0,0,0,0.55)',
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
                              <button
                                className="steam-btn"
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  background: 'rgba(0,0,0,0.55)',
                                  padding: '22px 8px',
                                }}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setCarouselIdx(
                                    (i) => (i - 1 + featuredList.length) % featuredList.length
                                  )
                                }}
                              >
                                <ArrowLeft size={20} />
                              </button>
                            </div>

                            <div
                              style={{
                                padding: '12px 14px',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                background: 'linear-gradient(180deg, #162332 0%, #0d1620 100%)',
                              }}
                            >
                              <div>
                                <h2
                                  style={{
                                    fontSize: 20,
                                    fontWeight: 500,
                                    color: '#ffffff',
                                    lineHeight: 1.2,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {currentHero.name}
                                </h2>

                                {/* 4 DISTINCT Screenshots with hover-to-preview */}
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: '1fr 1fr',
                                    gap: 7,
                                    marginTop: 10,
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
                                        opacity: heroHoverShot === shotUrl ? 1 : 0.86,
                                        outline:
                                          heroHoverShot === shotUrl
                                            ? '1px solid #66c0f4'
                                            : '1px solid transparent',
                                      }}
                                    />
                                  ))}
                                </div>

                                <div style={{ marginTop: 10, fontSize: 15, fontWeight: 500, color: '#fff' }}>
                                  Artık Mevcut
                                </div>
                                <div style={{ marginTop: 5, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  {currentHero.in_depotkeys && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        padding: '2px 7px',
                                        background: 'rgba(102, 192, 244, 0.2)',
                                        color: '#66c0f4',
                                        fontWeight: 600,
                                      }}
                                    >
                                      Sistemde Mevcut
                                    </span>
                                  )}
                                  <span style={{ fontSize: 11, padding: '2px 6px', background: 'rgba(255,255,255,0.1)', color: '#c6d4df' }}>
                                    Çok Satan
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <SteamPriceBadge
                                    discount={currentHero.discount_percent}
                                    original={currentHero.original_price}
                                    price={currentHero.price_text}
                                  />
                                  <span style={{ color: '#8f98a0' }}>
                                    <WindowsIcon size={13} />
                                  </span>
                                </div>
                                <button
                                  className="steam-btn steam-btn-blue"
                                  style={{ padding: '5px 10px', fontSize: 12 }}
                                  onClick={() => openStoreDetail(currentHero.id)}
                                >
                                  Detayları Gör
                                </button>
                              </div>
                            </div>
                          </div>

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
                        </>
                      )}
                    </section>

                    {/* Special Offers 3-Card Row */}
                    <section>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          letterSpacing: '0.07em',
                          color: '#ffffff',
                          marginBottom: 8,
                        }}
                      >
                        ÖZEL FIRSATLAR
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                        {SYSTEM_CATALOG.slice(3, 6).map((item) => (
                          <div
                            key={item.id}
                            className="steam-card"
                            onClick={() => openStoreDetail(item.id)}
                          >
                            <img
                              src={item.header_image}
                              alt={item.name}
                              style={{ width: '100%', height: 138, objectFit: 'cover', display: 'block' }}
                            />
                            <div
                              style={{
                                padding: 10,
                                background: 'linear-gradient(135deg, #1b3a54 0%, #10202e 100%)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 600,
                                    color: '#fff',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {item.name}
                                </div>
                                <div style={{ fontSize: 11, color: '#66c0f4', marginTop: 2 }}>
                                  Sistemde Mevcut
                                </div>
                              </div>
                              <SteamPriceBadge
                                discount={item.discount_percent}
                                original={item.original_price}
                                price={item.price_text}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Browse By Category (Steam Gradient Tiles) */}
                    <section>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          letterSpacing: '0.07em',
                          color: '#ffffff',
                          marginBottom: 8,
                        }}
                      >
                        KATEGORİLERE GÖZ AT
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                        {[
                          { label: 'AKSİYON', q: 'Aksiyon', grad: 'linear-gradient(135deg, rgba(169,28,28,0.85), rgba(27,40,56,0.9))', id: '2050650' },
                          { label: 'RYO / RPG', q: 'RYO', grad: 'linear-gradient(135deg, rgba(29,78,216,0.85), rgba(27,40,56,0.9))', id: '1086940' },
                          { label: 'AÇIK DÜNYA', q: 'Açık Dünya', grad: 'linear-gradient(135deg, rgba(13,148,136,0.85), rgba(27,40,56,0.9))', id: '1174180' },
                          { label: 'HAYATTA KALMA', q: 'Hayatta Kalma', grad: 'linear-gradient(135deg, rgba(180,83,9,0.85), rgba(27,40,56,0.9))', id: '1623730' },
                        ].map((cat) => (
                          <div
                            key={cat.label}
                            onClick={() => setStoreQuery(cat.q)}
                            style={{
                              height: 110,
                              borderRadius: 3,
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
                                paddingBottom: 14,
                                fontSize: 13.5,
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

                    {/* Iconic Steam Tabbed List + Right Hover Preview */}
                    <section>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <StoreTabBtn
                          active={storeListTab === 'new_releases'}
                          label="Yeni ve Popüler"
                          onClick={() => {
                            setStoreListTab('new_releases')
                            setHoveredStoreRow((store?.new_releases ?? SYSTEM_CATALOG)[0] ?? null)
                          }}
                        />
                        <StoreTabBtn
                          active={storeListTab === 'top_sellers'}
                          label="Çok Satanlar"
                          onClick={() => {
                            setStoreListTab('top_sellers')
                            setHoveredStoreRow((store?.top_sellers ?? SYSTEM_CATALOG)[0] ?? null)
                          }}
                        />
                        <StoreTabBtn
                          active={storeListTab === 'in_system'}
                          label={`Sistemde Mevcut (${SYSTEM_CATALOG.length})`}
                          onClick={() => {
                            setStoreListTab('in_system')
                            setHoveredStoreRow(SYSTEM_CATALOG[0])
                          }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '616px 312px', gap: 12 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {activeTabRows.slice(0, 18).map((item) => (
                            <div
                              key={item.id}
                              className={`steam-tab-row ${previewRow?.id === item.id ? 'active' : ''}`}
                              onMouseEnter={() => setHoveredStoreRow(item)}
                              onClick={() => openStoreDetail(item.id)}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                                <img
                                  src={item.header_image}
                                  alt={item.name}
                                  style={{ width: 156, height: 69, objectFit: 'cover', flexShrink: 0 }}
                                />
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontSize: 13.5,
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {item.name}
                                  </div>
                                  <div
                                    className="steam-row-sub"
                                    style={{ fontSize: 11, color: '#66c0f4', marginTop: 2 }}
                                  >
                                    {item.in_depotkeys ? 'Sistemde Mevcut' : 'Steam Mağaza'}
                                    {item.genres?.length ? ` • ${item.genres.slice(0, 2).join(', ')}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div style={{ paddingRight: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ opacity: 0.7 }}>
                                  <WindowsIcon size={12} />
                                </span>
                                <SteamPriceBadge
                                  discount={item.discount_percent}
                                  original={item.original_price}
                                  price={item.price_text}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {previewRow && (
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
                              position: 'sticky',
                              top: 10,
                            }}
                          >
                            <h3 style={{ fontSize: 18, fontWeight: 600 }}>{previewRow.name}</h3>
                            <div
                              style={{
                                padding: '5px 9px',
                                background: 'rgba(16, 22, 30, 0.14)',
                                borderRadius: 2,
                                fontSize: 11.5,
                                fontWeight: 600,
                              }}
                            >
                              {previewRow.in_depotkeys ? 'Sistemde Mevcut' : 'Steam Kataloğu'}
                            </div>
                            {previewShots.slice(0, 3).map((s, idx) => (
                              <img
                                key={idx}
                                src={s}
                                alt=""
                                style={{ width: '100%', height: 118, objectFit: 'cover', borderRadius: 2 }}
                              />
                            ))}
                            <button
                              className="steam-btn steam-btn-blue"
                              onClick={() => openStoreDetail(previewRow.id)}
                            >
                              Detayları Gör
                            </button>
                          </div>
                        )}
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STORE GAME DETAIL PAGE */}
        {tab === 'store' && selectedStoreGame && (
          <div className="scroll-area steam-store-bg" style={{ flex: 1, padding: '20px 28px' }}>
            <div style={{ maxWidth: 1080, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button className="steam-btn" onClick={() => setSelectedStoreGame(null)}>
                  <ArrowLeft size={15} />
                  <span>Mağazaya Dön</span>
                </button>
                <h1 style={{ fontSize: 24, fontWeight: 600, color: '#ffffff' }}>
                  {selectedStoreGame.name}
                </h1>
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

        {/* LIBRARY TAB */}
        {tab === 'library' && (
          <>
            <aside
              style={{
                width: 272,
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
                  <span>Ana Sayfa</span>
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
                    placeholder="Ada göre ara"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <MiniChip active={filter === 'all'} label="Tümü" onClick={() => setFilter('all')} />
                  <MiniChip
                    active={filter === 'in_system'}
                    label="Sistemde Mevcut"
                    onClick={() => setFilter('in_system')}
                  />
                  <MiniChip
                    active={filter === 'has_dlc'}
                    label="DLC"
                    onClick={() => setFilter('has_dlc')}
                  />
                  <MiniChip
                    active={filter === 'installed'}
                    label="Yüklü"
                    onClick={() => setFilter('installed')}
                  />
                </div>
              </div>

              <div
                style={{
                  padding: '4px 12px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#67c1f5',
                  letterSpacing: '0.06em',
                }}
              >
                OYUNLAR ({combinedGames.length})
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
                      color: g.installed_on_system ? '#ffffff' : '#b8c4d0',
                    }}
                  >
                    <img
                      src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/capsule_sm_120.jpg`}
                      alt=""
                      style={{ width: 22, height: 16, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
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
                  </div>
                ))}
              </div>
            </aside>

            <main className="scroll-area" style={{ flex: 1, background: '#1b2838' }}>
              {!selectedLibAppId ? (
                <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: 15, fontWeight: 600, color: '#dcdedf', letterSpacing: '0.04em' }}>
                      TÜM OYUNLAR ({combinedGames.length})
                    </h2>
                    <button
                      className="steam-btn steam-btn-blue"
                      onClick={() => setShowAddModal(true)}
                    >
                      <PlusCircle size={15} />
                      <span>Oyun Ekle</span>
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                      gap: 14,
                    }}
                  >
                    {combinedGames.map((g) => (
                      <div
                        key={g.app_id}
                        className="steam-card"
                        onClick={() => openLibraryGame(g.app_id)}
                        style={{ overflow: 'hidden', position: 'relative' }}
                      >
                        <img
                          src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/library_600x900.jpg`}
                          alt={g.name}
                          style={{ width: '100%', height: 236, objectFit: 'cover', display: 'block' }}
                          onError={(e) => {
                            const img = e.currentTarget as HTMLImageElement
                            if (!img.dataset.fallback) {
                              img.dataset.fallback = '1'
                              img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.app_id}/header.jpg`
                            }
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            padding: '2px 7px',
                            borderRadius: 2,
                            fontSize: 10,
                            fontWeight: 700,
                            background: g.installed_on_system
                              ? '#5c7e10'
                              : 'rgba(26, 159, 255, 0.85)',
                            color: '#fff',
                          }}
                        >
                          {g.installed_on_system ? 'YÜKLÜ' : 'SİSTEMDE MEVCUT'}
                        </div>
                        <div style={{ padding: 9, fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
                          {g.name}
                        </div>
                      </div>
                    ))}
                  </div>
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
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {selectedLibDetail?.installed_on_system ? (
                        <button
                          className="steam-btn steam-btn-green"
                          style={{ padding: '9px 26px', fontSize: 14 }}
                          onClick={() =>
                            callNopus('launch_steam_uri', {
                              uri: `steam://rungameid/${selectedLibAppId}`,
                            })
                          }
                        >
                          <Play size={16} />
                          <span>OYNA</span>
                        </button>
                      ) : (
                        <button
                          className="steam-btn steam-btn-blue"
                          style={{ padding: '9px 26px', fontSize: 14 }}
                          onClick={() =>
                            callNopus('launch_steam_uri', {
                              uri: `steam://install/${selectedLibAppId}`,
                            })
                          }
                        >
                          <Download size={16} />
                          <span>YÜKLE</span>
                        </button>
                      )}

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

                    <div style={{ fontSize: 12, color: '#8f98a0' }}>
                      {selectedLibDetail?.installed_on_system ? 'Bilgisayarda Yüklü' : 'Sistemde Mevcut'}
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

        {/* SETTINGS TAB */}
        {tab === 'settings' && (
          <div className="scroll-area" style={{ flex: 1, padding: '22px 28px' }}>
            <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#fff' }}>Ayarlar ve NopusV3 Altyapısı</h2>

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
                  <StatusPill label="Nopus Çekirdek DLL" ok={Boolean(data?.infra.core_dll_present)} />
                  <StatusPill label="Sistem Kancası" ok={Boolean(data?.infra.dwmapi_present && data?.infra.xinput_present)} />
                  <StatusPill label="Kütüphane Klasörü" ok={Boolean(data?.infra.lua_dir_present)} />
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
                  <img src={nopusLogo} alt="NopusV3" style={{ width: 42, height: 42, borderRadius: 6 }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#fff' }}>
                      Yapımcılar: Guestiyy
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--steam-text-muted)' }}>
                      NopusV3 • Açık Kaynak Steam Başlatıcı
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

      {/* Steam Client Bottom Status Bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span
            style={{ cursor: 'pointer', color: '#dcdedf', display: 'flex', alignItems: 'center', gap: 5 }}
            onClick={() => setShowAddModal(true)}
          >
            <PlusCircle size={13} color="#66c0f4" />
            Oyun Ekle
          </span>
          <span
            style={{ cursor: 'pointer' }}
            onClick={() => callNopus('launch_steam_uri', { uri: 'steam://open/downloads' })}
          >
            İndirmeleri Yönet
          </span>
        </div>
        <div>NopusV3 • Yapımcılar: Guestiyy</div>
      </footer>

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
                placeholder="Oyun adını yazın (ör: Cyberpunk, Elden Ring, GTA)..."
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
              />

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
      <div style={{ display: 'inline-flex', alignItems: 'center', height: 24 }}>
        <span
          style={{
            background: '#4c6b22',
            color: '#beee11',
            fontSize: 12,
            fontWeight: 700,
            padding: '0 6px',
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
            padding: '0 7px',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {original && (
            <span style={{ fontSize: 11, color: '#738895', textDecoration: 'line-through' }}>
              {original}
            </span>
          )}
          <span style={{ fontSize: 12, color: '#beee11', fontWeight: 600 }}>{price}</span>
        </div>
      </div>
    )
  }
  return <span style={{ fontSize: 12.5, color: '#acdbf5', fontWeight: 600 }}>{price}</span>
}

function StoreTabBtn({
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
        padding: '7px 14px',
        border: 'none',
        borderRadius: '3px 3px 0 0',
        cursor: 'pointer',
        fontSize: 13,
        fontWeight: 600,
        background: active ? '#1a2a3a' : 'transparent',
        color: active ? '#ffffff' : '#66c0f4',
      }}
    >
      {label}
    </button>
  )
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

function StoreSideGroup({
  title,
  items,
}: {
  title: string
  items: { label: string; onClick: () => void }[]
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#536f86', letterSpacing: '0.06em' }}>
        {title}
      </div>
      {items.map((it) => (
        <div
          key={it.label}
          onClick={it.onClick}
          style={{ fontSize: 12.5, color: '#7cc5fb', cursor: 'pointer', padding: '1px 0' }}
        >
          {it.label}
        </div>
      ))}
    </div>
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
          gridTemplateColumns: '1.6fr 1fr',
          gap: 16,
          background: '#0f1822',
          padding: 16,
          borderRadius: 4,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: '#000', borderRadius: 3, overflow: 'hidden', height: 290 }}>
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
            <img src={game.header_image} alt={game.name} style={{ width: '100%', borderRadius: 3 }} />
          )}
          <p style={{ fontSize: 12.5, color: '#c6d4df', lineHeight: 1.45 }}>
            {game.short_description || 'Steam Store açıklaması bulunmuyor.'}
          </p>
          <div style={{ fontSize: 12, color: 'var(--steam-text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {game.developers.length > 0 && (
              <div>
                Geliştirici: <span style={{ color: '#66c0f4' }}>{game.developers.join(', ')}</span>
              </div>
            )}
            {game.release_date && <div>Çıkış: {game.release_date}</div>}
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {game.in_lua ? (
              <>
                <button
                  className="steam-btn steam-btn-blue"
                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                  disabled={busy === `add_${game.app_id}`}
                  onClick={onAddGame}
                >
                  <RefreshCw size={13} />
                  <span>Yeniden Kur</span>
                </button>
                <button
                  className="steam-btn steam-btn-danger"
                  style={{ padding: '6px 12px', fontSize: 12.5 }}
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
                style={{ flex: 1 }}
                disabled={busy === `add_${game.app_id}`}
                onClick={onAddGame}
              >
                <Gamepad2 size={15} />
                <span>Kütüphaneye Ekle</span>
              </button>
            )}
            <button
              className="steam-btn steam-btn-green"
              style={{ padding: '6px 12px', fontSize: 12.5 }}
              onClick={() => onLaunchUri(`steam://install/${game.app_id}`)}
            >
              <Download size={14} />
              <span>İndir</span>
            </button>
          </div>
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
        padding: '3px 7px',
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
