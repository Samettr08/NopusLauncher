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
  KeyRound,
  Layers,
  Maximize2,
  Minus,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
  XCircle,
} from 'lucide-react'
import nopusLogo from './assets/nopus_logo.png'
import introVideo from './assets/intro_hd.mp4'
import { callNopus, windowControl } from './ipc'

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
}

interface InitPayload {
  cache_dir: string
  depotkeys_count: number
  infra: InfraStatus
  installed_games: InstalledGame[]
  lua_games: LuaGameEntry[]
}

interface DepotMatch {
  depot_id: string
  key: string
}

interface DlcInfo {
  app_id: string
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
  matched_depots: DepotMatch[]
  installed_on_system: boolean
  in_lua: boolean
  message: string
}

interface StoreCapsule {
  id: string
  name: string
  header_image: string
  large_capsule_image: string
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

type TabKey = 'store' | 'library' | 'add' | 'depotkeys' | 'settings'
type LibFilter = 'all' | 'not_installed' | 'has_dlc' | 'installed'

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

export default function App() {
  const [showIntro, setShowIntro] = useState(true)
  const [introMuted, setIntroMuted] = useState(true)

  const [tab, setTab] = useState<TabKey>('store')
  const [filter, setFilter] = useState<LibFilter>('all')
  const [search, setSearch] = useState('')
  const [steamPath, setSteamPath] = useState('')
  const [data, setData] = useState<InitPayload | null>(null)
  const [store, setStore] = useState<StoreFeaturedPayload | null>(null)
  const [carouselIdx, setCarouselIdx] = useState(0)

  const [selectedStoreGame, setSelectedStoreGame] = useState<SteamAppLookup | null>(null)
  const [selectedLibAppId, setSelectedLibAppId] = useState<string | null>(null)
  const [selectedLibDetail, setSelectedLibDetail] = useState<SteamAppLookup | null>(null)

  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)

  // Add Game tab
  const [addAppId, setAddAppId] = useState('')
  const [lookupResult, setLookupResult] = useState<SteamAppLookup | null>(null)
  const [customDepotId, setCustomDepotId] = useState('')
  const [customDepotKey, setCustomDepotKey] = useState('')

  // DepotKeys tab
  const [depotQuery, setDepotQuery] = useState('')
  const [depotResults, setDepotResults] = useState<DepotMatch[]>([])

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
  }

  useEffect(() => {
    refreshState()
    callNopus<StoreFeaturedPayload>('get_store_featured').then((s) => {
      if (s) setStore(s)
    })
  }, [])

  useEffect(() => {
    if (tab !== 'depotkeys') return
    const timer = setTimeout(async () => {
      const rows = await callNopus<DepotMatch[]>('search_depotkeys', {
        query: depotQuery,
        limit: 80,
      })
      setDepotResults(Array.isArray(rows) ? rows : [])
    }, 180)
    return () => clearTimeout(timer)
  }, [tab, depotQuery, data?.depotkeys_count])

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
        name: inst?.name || `Steam App #${appId}`,
        installed_on_system: Boolean(inst),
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
      if (filter === 'not_installed') return !item.installed_on_system
      if (filter === 'installed') return item.installed_on_system
      if (filter === 'has_dlc') return item.depot_count > 1
      return true
    })
  }, [data, search, filter])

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
    }
  }

  const handleSyncDepotKeys = async () => {
    setBusy('depotkeys')
    const res = await callNopus<ActionResult>('sync_depotkeys')
    setBusy(null)
    notify(res.ok, res.message)
    await refreshState()
  }

  const handleInstallInfra = async () => {
    setBusy('infra')
    const res = await callNopus<ActionResult>('install_opensteamtool', {
      steam_path: steamPath,
    })
    setBusy(null)
    notify(res.ok, res.message)
    await refreshState()
  }

  const handleRestartSteam = async () => {
    setBusy('steam')
    const res = await callNopus<ActionResult>('restart_steam', {
      steam_path: steamPath,
    })
    setBusy(null)
    notify(res.ok, res.message)
  }

  const handleLookupApp = async () => {
    if (!addAppId.trim()) return
    setBusy('lookup')
    const res = await callNopus<SteamAppLookup>('lookup_app', {
      steam_path: steamPath,
      app_id: addAppId.trim(),
    })
    setBusy(null)
    setLookupResult(res)
    if (!res.ok) notify(false, res.message)
  }

  const handleAddGame = async (target?: SteamAppLookup | null) => {
    const src = target ?? lookupResult
    const appId = (src?.app_id || addAppId).trim()
    if (!appId) {
      notify(false, 'Lütfen geçerli bir AppID girin.')
      return
    }
    const depots: { depot_id: string; key?: string }[] = []
    if (src) {
      for (const m of src.matched_depots) {
        depots.push({ depot_id: m.depot_id, key: m.key })
      }
      for (const d of src.dlc_ids) {
        if (d.has_key) {
          depots.push({ depot_id: d.app_id })
        }
      }
    }
    if (!target && customDepotId.trim()) {
      depots.push({
        depot_id: customDepotId.trim(),
        key: customDepotKey.trim() || undefined,
      })
    }

    setBusy('add_game')
    const res = await callNopus<ActionResult>('add_game', {
      steam_path: steamPath,
      app_id: appId,
      depots,
    })
    setBusy(null)
    notify(res.ok, res.message)
    if (res.ok) {
      await refreshState()
      if (src) {
        setSelectedStoreGame({ ...src, in_lua: true })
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
      if (selectedLibAppId === appId) {
        await openLibraryGame(appId)
      }
      if (selectedStoreGame?.app_id === appId) {
        await openStoreDetail(appId)
      }
    }
  }

  const handleRemoveLua = async (appId: string) => {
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

  const featuredList = store?.featured ?? []
  const currentHero = featuredList[carouselIdx % Math.max(1, featuredList.length)]

  return (
    <div className="steam-shell">
      {/* Splash Intro Video Overlay */}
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
            onEnded={() => setShowIntro(false)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 24,
              right: 24,
              display: 'flex',
              gap: 10,
            }}
          >
            <button
              className="steam-btn"
              onClick={() => setIntroMuted((m) => !m)}
              style={{ background: 'rgba(23, 29, 37, 0.85)' }}
            >
              {introMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>{introMuted ? 'Sesi Aç' : 'Sesi Kapat'}</span>
            </button>
            <button
              className="steam-btn steam-btn-blue"
              onClick={() => setShowIntro(false)}
            >
              <span>Atla</span>
            </button>
          </div>
        </div>
      )}

      {/* Steam Client Top Header */}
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
        {/* Top Utility Bar */}
        <div
          style={{
            height: 34,
            padding: '0 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            color: 'var(--steam-text-muted)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={nopusLogo} alt="Nopus" style={{ width: 20, height: 20, borderRadius: 4 }} />
            <span style={{ fontWeight: 700, color: '#dcdedf', letterSpacing: '0.04em' }}>
              NOPUSLAUNCHER
            </span>
            <span style={{ opacity: 0.4 }}>|</span>
            <span>OpenSteamTool 1.4.8</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#66c0f4' }}>
              <KeyRound size={12} />
              {(data?.depotkeys_count ?? 0).toLocaleString('tr-TR')} Key
            </span>
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                color: data?.infra.ready ? '#a4d007' : '#fbbf24',
              }}
            >
              {data?.infra.ready ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
              {data?.infra.ready ? 'Altyapı Hazır' : 'Altyapı Eksik'}
            </span>
            <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
              <button
                className="steam-btn"
                style={{ padding: '4px 7px', background: 'transparent' }}
                onClick={() => windowControl('window_minimize')}
                title="Küçült"
              >
                <Minus size={13} />
              </button>
              <button
                className="steam-btn"
                style={{ padding: '4px 7px', background: 'transparent' }}
                onClick={() => windowControl('window_maximize')}
                title="Büyüt"
              >
                <Maximize2 size={12} />
              </button>
              <button
                className="steam-btn steam-btn-danger"
                style={{ padding: '4px 7px', background: 'transparent' }}
                onClick={() => windowControl('window_close')}
                title="Kapat"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Steam Main Navigation Row */}
        <div
          style={{
            height: 44,
            padding: '0 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            background: '#171d25',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="steam-btn"
              style={{ padding: 5, background: 'transparent', color: '#8f98a0' }}
              onClick={() => {
                if (tab === 'store' && selectedStoreGame) setSelectedStoreGame(null)
                else if (tab === 'library' && selectedLibAppId) setSelectedLibAppId(null)
              }}
              title="Geri"
            >
              <ArrowLeft size={16} />
            </button>
            <button
              className="steam-btn"
              style={{ padding: 5, background: 'transparent', color: '#8f98a0' }}
              title="İleri"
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
              label={`KÜTÜPHANE (${combinedGames.length})`}
              onClick={() => setTab('library')}
            />
            <SteamNavTab
              active={tab === 'add'}
              label="OYUN EKLE"
              onClick={() => setTab('add')}
            />
            <SteamNavTab
              active={tab === 'depotkeys'}
              label="DEPOTKEYS"
              onClick={() => setTab('depotkeys')}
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
          <div className="scroll-area" style={{ flex: 1, padding: '20px 28px' }}>
            <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 26 }}>
              {/* Featured Carousel */}
              <section>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: '#ffffff',
                    marginBottom: 10,
                  }}
                >
                  ÖNE ÇIKANLAR VE TAVSİYE EDİLENLER
                </div>
                {currentHero ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.7fr 1fr',
                      background: '#0f1922',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                      borderRadius: 3,
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    <div
                      style={{ position: 'relative', cursor: 'pointer', minHeight: 300 }}
                      onClick={() => openStoreDetail(currentHero.id)}
                    >
                      <img
                        src={currentHero.large_capsule_image || currentHero.header_image}
                        alt={currentHero.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <button
                        className="steam-btn"
                        style={{
                          position: 'absolute',
                          left: 10,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'rgba(0,0,0,0.65)',
                          padding: '14px 8px',
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setCarouselIdx((i) => (i - 1 + featuredList.length) % featuredList.length)
                        }}
                      >
                        <ArrowLeft size={18} />
                      </button>
                    </div>

                    <div
                      style={{
                        padding: 18,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        background: 'linear-gradient(135deg, #162230 0%, #0d151e 100%)',
                      }}
                    >
                      <div>
                        <h2 style={{ fontSize: 22, fontWeight: 500, color: '#ffffff' }}>
                          {currentHero.name}
                        </h2>
                        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {currentHero.in_depotkeys && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: '3px 8px',
                                borderRadius: 2,
                                background: 'rgba(102, 192, 244, 0.2)',
                                color: '#66c0f4',
                                fontWeight: 600,
                              }}
                            >
                              DepotKey Mevcut
                            </span>
                          )}
                          {currentHero.discount_percent > 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: '3px 8px',
                                borderRadius: 2,
                                background: '#4c6b22',
                                color: '#beee11',
                                fontWeight: 700,
                              }}
                            >
                              -{currentHero.discount_percent}%
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ fontSize: 14, color: '#acdbf5' }}>{currentHero.price_text}</div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            className="steam-btn steam-btn-blue"
                            style={{ flex: 1 }}
                            onClick={() => openStoreDetail(currentHero.id)}
                          >
                            İncele & Fragman
                          </button>
                          <button
                            className="steam-btn"
                            style={{ padding: '8px 10px' }}
                            onClick={() =>
                              setCarouselIdx((i) => (i + 1) % Math.max(1, featuredList.length))
                            }
                          >
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="steam-panel" style={{ padding: 28, color: 'var(--steam-text-muted)' }}>
                    Steam Mağaza vitrini yükleniyor...
                  </div>
                )}
              </section>

              {/* Popular New Releases */}
              <section>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: '#ffffff',
                    marginBottom: 10,
                  }}
                >
                  POPÜLER YENİ ÇIKANLAR
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 12,
                  }}
                >
                  {(store?.new_releases ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="steam-card"
                      onClick={() => openStoreDetail(item.id)}
                    >
                      <img
                        src={item.header_image}
                        alt={item.name}
                        style={{ width: '100%', height: 112, objectFit: 'cover', display: 'block' }}
                      />
                      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#ffffff' }}>
                          {item.name}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <span style={{ color: '#acdbf5' }}>{item.price_text}</span>
                          {item.in_depotkeys && (
                            <span style={{ color: '#66c0f4', fontSize: 11 }}>Key Var</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* STORE GAME DETAIL PAGE (Trailer + System Requirements + DLC + Add) */}
        {tab === 'store' && selectedStoreGame && (
          <div className="scroll-area" style={{ flex: 1, padding: '20px 28px' }}>
            <div style={{ maxWidth: 1080, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button className="steam-btn" onClick={() => setSelectedStoreGame(null)}>
                  <ArrowLeft size={15} />
                  <span>Mağazaya Dön</span>
                </button>
                <h1 style={{ fontSize: 24, fontWeight: 600, color: '#ffffff' }}>
                  {selectedStoreGame.name}
                </h1>
                {selectedStoreGame.metacritic && (
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 2,
                      background: '#66cc33',
                      color: '#000',
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    {selectedStoreGame.metacritic}
                  </span>
                )}
              </div>

              <GameDetailView
                game={selectedStoreGame}
                busy={busy}
                onAddGame={() => handleAddGame(selectedStoreGame)}
                onToggleDlc={(dlcId, en) => handleToggleDlc(selectedStoreGame.app_id, dlcId, en)}
                onLaunchUri={(uri) => callNopus('launch_steam_uri', { uri })}
              />
            </div>
          </div>
        )}

        {/* LIBRARY TAB (Classic Steam Left List + Right Covers / Customization) */}
        {tab === 'library' && (
          <>
            {/* Left Sidebar Game List */}
            <aside
              style={{
                width: 265,
                background: '#171d25',
                borderRight: '1px solid rgba(255,255,255,0.06)',
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
              }}
            >
              <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#8f98a0' }}
                  />
                  <input
                    className="steam-input"
                    style={{ paddingLeft: 32, fontSize: 12 }}
                    placeholder="Ada göre ara..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <MiniChip active={filter === 'all'} label="Tümü" onClick={() => setFilter('all')} />
                  <MiniChip
                    active={filter === 'not_installed'}
                    label="Sistemde Yok"
                    onClick={() => setFilter('not_installed')}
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

              <div className="scroll-area" style={{ flex: 1, padding: '4px 6px' }}>
                {combinedGames.map((g) => (
                  <div
                    key={g.app_id}
                    onClick={() => openLibraryGame(g.app_id)}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 2,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      background: selectedLibAppId === g.app_id ? '#2a475e' : 'transparent',
                      color: g.installed_on_system ? '#ffffff' : '#8f98a0',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.name}
                    </span>
                    {g.in_lua && (
                      <span style={{ fontSize: 10, color: '#66c0f4', marginLeft: 6 }}>LUA</span>
                    )}
                  </div>
                ))}
              </div>
            </aside>

            {/* Right Library Content */}
            <main className="scroll-area" style={{ flex: 1, padding: 22 }}>
              {!selectedLibAppId ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: 16, fontWeight: 600, color: '#ffffff' }}>
                      TÜM OYUNLAR ({combinedGames.length})
                    </h2>
                    <button className="steam-btn steam-btn-blue" onClick={() => setTab('add')}>
                      <PlusCircle size={15} />
                      <span>Oyun Kütüphane Ekle</span>
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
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
                          style={{ width: '100%', height: 240, objectFit: 'cover', display: 'block' }}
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
                            background: g.installed_on_system ? '#5c7e10' : 'rgba(15, 23, 42, 0.85)',
                            color: '#fff',
                          }}
                        >
                          {g.installed_on_system ? 'YÜKLÜ' : 'SİSTEMDE YOK'}
                        </div>
                        <div style={{ padding: 9, fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
                          {g.name}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <button
                        className="steam-btn"
                        onClick={() => {
                          setSelectedLibAppId(null)
                          setSelectedLibDetail(null)
                        }}
                      >
                        <ArrowLeft size={15} />
                        <span>Tüm Oyunlar</span>
                      </button>
                      <h1 style={{ fontSize: 22, fontWeight: 600, color: '#fff' }}>
                        {selectedLibDetail?.name ?? `Steam App #${selectedLibAppId}`}
                      </h1>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      {selectedLibDetail?.installed_on_system ? (
                        <button
                          className="steam-btn steam-btn-green"
                          onClick={() =>
                            callNopus('launch_steam_uri', {
                              uri: `steam://rungameid/${selectedLibAppId}`,
                            })
                          }
                        >
                          <Play size={15} />
                          <span>OYNA</span>
                        </button>
                      ) : (
                        <button
                          className="steam-btn steam-btn-blue"
                          onClick={() =>
                            callNopus('launch_steam_uri', {
                              uri: `steam://install/${selectedLibAppId}`,
                            })
                          }
                        >
                          <Download size={15} />
                          <span>İNDİR</span>
                        </button>
                      )}
                      <button
                        className="steam-btn steam-btn-danger"
                        onClick={() => handleRemoveLua(selectedLibAppId)}
                      >
                        <Trash2 size={14} />
                        <span>Lua Kaldır</span>
                      </button>
                      {selectedLibDetail?.installed_on_system && (
                        <button
                          className="steam-btn steam-btn-danger"
                          onClick={() =>
                            callNopus('launch_steam_uri', {
                              uri: `steam://uninstall/${selectedLibAppId}`,
                            })
                          }
                        >
                          <span>Sistemden Sil</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedLibDetail ? (
                    <GameDetailView
                      game={selectedLibDetail}
                      busy={busy}
                      onAddGame={() => handleAddGame(selectedLibDetail)}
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
              )}
            </main>
          </>
        )}

        {/* ADD GAME TAB */}
        {tab === 'add' && (
          <div className="scroll-area" style={{ flex: 1, padding: '22px 28px' }}>
            <div style={{ maxWidth: 1020, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 600, color: '#fff' }}>
                  Oyun Kütüphaneye Ekle
                </h2>
                <p style={{ fontSize: 13, color: 'var(--steam-text-muted)', marginTop: 4 }}>
                  AppID ile Steam Store bilgilerini (fragman, sistem gereksinimleri, DLC) sorgulayın
                  ve OpenSteamTool Lua klasörüne otomatik yazın.
                </p>
              </div>

              <div className="steam-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    className="steam-input"
                    placeholder="Steam AppID (ör: 1091500, 1245620, 1361510)"
                    value={addAppId}
                    onChange={(e) => setAddAppId(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleLookupApp()}
                  />
                  <button className="steam-btn" disabled={busy === 'lookup'} onClick={handleLookupApp}>
                    <Search size={15} />
                    <span>{busy === 'lookup' ? 'Sorgulanıyor...' : 'Steam Sorgula'}</span>
                  </button>
                  <button
                    className="steam-btn steam-btn-blue"
                    disabled={busy === 'add_game'}
                    onClick={() => handleAddGame()}
                  >
                    <Download size={15} />
                    <span>{busy === 'add_game' ? 'Yazılıyor...' : 'Otomatik Ekle (.lua)'}</span>
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                  <input
                    className="steam-input"
                    placeholder="Opsiyonel DepotID"
                    value={customDepotId}
                    onChange={(e) => setCustomDepotId(e.target.value)}
                  />
                  <input
                    className="steam-input"
                    placeholder="Opsiyonel Depot Key (boş bırakılırsa depotkeys.json kullanılır)"
                    value={customDepotKey}
                    onChange={(e) => setCustomDepotKey(e.target.value)}
                  />
                </div>
              </div>

              {lookupResult && (
                <GameDetailView
                  game={lookupResult}
                  busy={busy}
                  onAddGame={() => handleAddGame(lookupResult)}
                  onToggleDlc={(dlcId, en) => handleToggleDlc(lookupResult.app_id, dlcId, en)}
                  onLaunchUri={(uri) => callNopus('launch_steam_uri', { uri })}
                />
              )}
            </div>
          </div>
        )}

        {/* DEPOTKEYS TAB */}
        {tab === 'depotkeys' && (
          <div className="scroll-area" style={{ flex: 1, padding: '22px 28px' }}>
            <div style={{ maxWidth: 1020, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ fontSize: 19, fontWeight: 600, color: '#fff' }}>
                    DepotKeys Veritabanı
                  </h2>
                  <p style={{ fontSize: 13, color: 'var(--steam-text-muted)' }}>
                    {(data?.depotkeys_count ?? 0).toLocaleString('tr-TR')} anahtar bellekte indekslendi.
                  </p>
                </div>
                <button
                  className="steam-btn steam-btn-blue"
                  onClick={handleSyncDepotKeys}
                  disabled={busy === 'depotkeys'}
                >
                  <RefreshCw size={14} />
                  <span>{busy === 'depotkeys' ? 'İndiriliyor...' : 'DepotKeys Güncelle'}</span>
                </button>
              </div>

              <input
                className="steam-input"
                placeholder="DepotID ile ara (ör: 785481, 1372321)..."
                value={depotQuery}
                onChange={(e) => setDepotQuery(e.target.value)}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {depotResults.map((row) => (
                  <div
                    key={row.depot_id}
                    className="steam-panel"
                    style={{
                      padding: '9px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Layers size={14} color="#66c0f4" />
                      <strong style={{ fontSize: 13 }}>{row.depot_id}</strong>
                    </div>
                    <code style={{ fontSize: 12, color: 'var(--steam-text-muted)' }}>{row.key}</code>
                    <button
                      className="steam-btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => {
                        navigator.clipboard?.writeText(row.key)
                        notify(true, `${row.depot_id} anahtarı kopyalandı.`)
                      }}
                    >
                      Kopyala
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {tab === 'settings' && (
          <div className="scroll-area" style={{ flex: 1, padding: '22px 28px' }}>
            <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#fff' }}>Ayarlar ve Altyapı</h2>

              <div className="steam-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FolderOpen size={16} color="#66c0f4" />
                  <span>Steam Dizini & OpenSteamTool Altyapısı</span>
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
                  <StatusPill label="dwmapi.dll" ok={Boolean(data?.infra.dwmapi_present)} />
                  <StatusPill label="xinput1_4.dll" ok={Boolean(data?.infra.xinput_present)} />
                  <StatusPill label="OpenSteamTool.dll" ok={Boolean(data?.infra.core_dll_present)} />
                  <StatusPill label="opensteamtool.toml" ok={Boolean(data?.infra.toml_present)} />
                  <StatusPill label="config/lua" ok={Boolean(data?.infra.lua_dir_present)} />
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
                  <button className="steam-btn" onClick={() => setShowIntro(true)}>
                    <Film size={15} />
                    <span>Açılış Animasyonunu İzle</span>
                  </button>
                </div>
              </div>

              {/* Credits / Yapımcılar */}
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
                      NopusLauncher • OpenSteamTool Altyapısı
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    className="steam-btn"
                    onClick={() => windowControl('open_url', { url: 'https://github.com/Samettr08' })}
                  >
                    <GitHubLogo size={17} />
                    <span>GitHub (Samettr08)</span>
                  </button>
                  <button
                    className="steam-btn"
                    onClick={() =>
                      windowControl('open_url', { url: 'https://github.com/OpenSteam001/OpenSteamTool' })
                    }
                  >
                    <GitHubLogo size={17} />
                    <span>OpenSteamTool</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Steam Client Bottom Status Bar */}
      <footer
        style={{
          height: 30,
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            style={{ cursor: 'pointer', color: '#dcdedf' }}
            onClick={() => setTab('add')}
          >
            + Oyun Ekle
          </span>
          <span
            style={{ cursor: 'pointer' }}
            onClick={() => callNopus('launch_steam_uri', { uri: 'steam://open/downloads' })}
          >
            İndirmeleri Yönet
          </span>
        </div>
        <div>Yapımcılar: Guestiyy • Samettr08</div>
      </footer>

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

function GameDetailView({
  game,
  busy,
  onAddGame,
  onToggleDlc,
  onLaunchUri,
}: {
  game: SteamAppLookup
  busy: string | null
  onAddGame: () => void
  onToggleDlc: (dlcId: string, enable: boolean) => void
  onLaunchUri: (uri: string) => void
}) {
  const trailer = game.movies?.[0]
  const [activeMedia, setActiveMedia] = useState<'trailer' | string>(
    trailer?.mp4_url || trailer?.webm_url ? 'trailer' : game.screenshots?.[0] || game.header_image
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Hero: Trailer/Screenshots + Right Metadata */}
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
                <Film
                  size={16}
                  color="#fff"
                  style={{ position: 'absolute', bottom: 4, right: 4 }}
                />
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
            <img
              src={game.header_image}
              alt={game.name}
              style={{ width: '100%', borderRadius: 3 }}
            />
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
            <div>
              Sistem Durumu:{' '}
              <strong style={{ color: game.installed_on_system ? '#a4d007' : '#fbbf24' }}>
                {game.installed_on_system ? 'Sistemde Kurulu' : 'Sistemde Yok'}
              </strong>
            </div>
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', gap: 8 }}>
            <button
              className="steam-btn steam-btn-blue"
              style={{ flex: 1 }}
              disabled={busy === 'add_game'}
              onClick={onAddGame}
            >
              <Gamepad2 size={15} />
              <span>{game.in_lua ? 'Lua Güncelle' : 'Kütüphaneye Ekle'}</span>
            </button>
            <button
              className="steam-btn steam-btn-green"
              onClick={() => onLaunchUri(`steam://install/${game.app_id}`)}
            >
              <Download size={15} />
              <span>İndir</span>
            </button>
          </div>
        </div>
      </div>

      {/* DLC Management */}
      <div className="steam-panel" style={{ padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 10 }}>
          DLC Yönetimi ({game.dlc_ids.length} DLC •{' '}
          {game.dlc_ids.filter((d) => d.has_key).length} Anahtar Mevcut)
        </div>
        {game.dlc_ids.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--steam-text-muted)' }}>
            Bu oyun için listelenen DLC bulunamadı.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
              gap: 8,
            }}
          >
            {game.dlc_ids.slice(0, 24).map((dlc) => (
              <div
                key={dlc.app_id}
                style={{
                  padding: '8px 10px',
                  background: '#16202d',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 3,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>DLC #{dlc.app_id}</div>
                  <div style={{ fontSize: 11, color: dlc.has_key ? '#66c0f4' : '#8f98a0' }}>
                    {dlc.has_key ? 'DepotKey Mevcut' : 'Key Yok'}
                  </div>
                </div>
                <button
                  className={dlc.enabled_in_lua ? 'steam-btn steam-btn-danger' : 'steam-btn steam-btn-blue'}
                  style={{ padding: '4px 9px', fontSize: 11 }}
                  disabled={busy === `dlc_${dlc.app_id}`}
                  onClick={() => onToggleDlc(dlc.app_id, !dlc.enabled_in_lua)}
                >
                  {dlc.enabled_in_lua ? (
                    <>
                      <Minus size={12} /> Çıkar
                    </>
                  ) : (
                    <>
                      <Plus size={12} /> Ekle
                    </>
                  )}
                </button>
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
