declare global {
  interface Window {
    ipc?: {
      postMessage: (msg: string) => void
    }
    __nopusResolve?: (id: string, payload: unknown) => void
  }
}

const pending = new Map<string, (val: unknown) => void>()

window.__nopusResolve = (id: string, payload: unknown) => {
  const cb = pending.get(id)
  if (cb) {
    pending.delete(id)
    if (typeof payload === 'string') {
      try {
        cb(JSON.parse(payload))
        return
      } catch {
        // pass raw string if not JSON
      }
    }
    cb(payload)
  }
}

const LONG_TIMEOUT_CMDS = new Set(['sync_depotkeys', 'add_game', 'fix_all', 'install_opensteamtool'])

export function callNopus<T = unknown>(
  cmd: string,
  args: Record<string, unknown> = {}
): Promise<T> {
  if (!window.ipc) {
    return mockFallback<T>(cmd, args)
  }
  const timeoutMs = LONG_TIMEOUT_CMDS.has(cmd) ? 120000 : 30000
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id)
        resolve({ ok: false, message: `IPC zaman aşımı (${cmd}).` } as T)
      }
    }, timeoutMs)
    pending.set(id, (val) => {
      clearTimeout(timer)
      resolve(val as T)
    })
    window.ipc!.postMessage(JSON.stringify({ id, cmd, args }))
  })
}

export function windowControl(
  cmd: 'window_drag' | 'window_minimize' | 'window_maximize' | 'window_close' | 'open_url',
  args: Record<string, unknown> = {}
) {
  if (window.ipc) {
    window.ipc.postMessage(JSON.stringify({ id: 'win', cmd, args }))
  } else if (cmd === 'open_url' && typeof args.url === 'string') {
    window.open(args.url, '_blank')
  }
}

export const SYSTEM_CATALOG = [
  { id: '1091500', name: 'Cyberpunk 2077', genres: ['RYO', 'Açık Dünya', 'Bilim Kurgu'], original_price: '$59.99', price_text: '$29.99', discount_percent: 50, in_depotkeys: true },
  { id: '1245620', name: 'ELDEN RING', genres: ['RYO', 'Souls-like', 'Karanlık Fantezi'], original_price: '$59.99', price_text: '$41.99', discount_percent: 30, in_depotkeys: true },
  { id: '2358720', name: 'Black Myth: Wukong', genres: ['Aksiyon', 'RYO', 'Mitoloji'], original_price: '$59.99', price_text: '$59.99', discount_percent: 0, in_depotkeys: true },
  { id: '1174180', name: 'Red Dead Redemption 2', genres: ['Açık Dünya', 'Macera', 'Hikaye'], original_price: '$59.99', price_text: '$19.79', discount_percent: 67, in_depotkeys: true },
  { id: '271590', name: 'Grand Theft Auto V', genres: ['Açık Dünya', 'Aksiyon', 'Çok Oyunculu'], original_price: '$29.99', price_text: '$14.99', discount_percent: 50, in_depotkeys: true },
  { id: '1086940', name: "Baldur's Gate 3", genres: ['RYO', 'Strateji', 'Eşli'], original_price: '$59.99', price_text: '$47.99', discount_percent: 20, in_depotkeys: true },
  { id: '1593500', name: 'God of War', genres: ['Aksiyon', 'Macera', 'Tek Oyunculu'], original_price: '$49.99', price_text: '$24.99', discount_percent: 50, in_depotkeys: true },
  { id: '292030', name: 'The Witcher 3: Wild Hunt', genres: ['RYO', 'Açık Dünya', 'Fantezi'], original_price: '$39.99', price_text: '$9.99', discount_percent: 75, in_depotkeys: true },
  { id: '990080', name: 'Hogwarts Legacy', genres: ['Büyü', 'Açık Dünya', 'RYO'], original_price: '$59.99', price_text: '$17.99', discount_percent: 70, in_depotkeys: true },
  { id: '1551360', name: 'Forza Horizon 5', genres: ['Yarış', 'Açık Dünya', 'Simülasyon'], original_price: '$59.99', price_text: '$29.99', discount_percent: 50, in_depotkeys: true },
  { id: '2050650', name: 'Resident Evil 4', genres: ['Hayatta Kalma', 'Korku', 'Aksiyon'], original_price: '$39.99', price_text: '$19.99', discount_percent: 50, in_depotkeys: true },
  { id: '814380', name: 'Sekiro™: Shadows Die Twice', genres: ['Aksiyon', 'Souls-like', 'Zor'], original_price: '$59.99', price_text: '$29.99', discount_percent: 50, in_depotkeys: true },
  { id: '1623730', name: 'Palworld', genres: ['Hayatta Kalma', 'Açık Dünya', 'Eşli'], original_price: '$29.99', price_text: '$22.49', discount_percent: 25, in_depotkeys: true },
  { id: '2215430', name: 'Ghost of Tsushima YÖNETMEN SÜRÜMÜ', genres: ['Aksiyon', 'Açık Dünya', 'Samuray'], original_price: '$59.99', price_text: '$47.99', discount_percent: 20, in_depotkeys: true },
  { id: '1817070', name: 'Marvel’s Spider-Man Remastered', genres: ['Aksiyon', 'Süper Kahraman', 'Açık Dünya'], original_price: '$59.99', price_text: '$35.99', discount_percent: 40, in_depotkeys: true },
  { id: '227300', name: 'Euro Truck Simulator 2', genres: ['Simülasyon', 'Sürüş', 'Açık Dünya'], original_price: '$19.99', price_text: '$4.99', discount_percent: 75, in_depotkeys: true },
  { id: '1145360', name: 'Hades', genres: ['Roguelike', 'Aksiyon', 'Bağımsız'], original_price: '$24.99', price_text: '$9.99', discount_percent: 60, in_depotkeys: true },
  { id: '252490', name: 'Rust', genres: ['Hayatta Kalma', 'Çok Oyunculu', 'Üretim'], original_price: '$39.99', price_text: '$19.99', discount_percent: 50, in_depotkeys: true },
].map((g) => ({
  ...g,
  header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`,
  large_capsule_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/capsule_616x353.jpg`,
  screenshots: [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/library_hero.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/capsule_616x353.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/library_600x900.jpg`,
  ],
}))

const GAME_DLCS: Record<string, { app_id: string; name: string; enabled_in_lua: boolean }[]> = {
  '1091500': [
    { app_id: '2138330', name: 'Cyberpunk 2077: Phantom Liberty', enabled_in_lua: true },
    { app_id: '1495710', name: 'Cyberpunk 2077 REDmod', enabled_in_lua: true },
  ],
  '1245620': [
    { app_id: '2778580', name: 'ELDEN RING Shadow of the Erdtree', enabled_in_lua: true },
    { app_id: '2778590', name: 'ELDEN RING Shadow of the Erdtree Artbook & Soundtrack', enabled_in_lua: false },
  ],
  '292030': [
    { app_id: '378649', name: 'The Witcher 3: Wild Hunt - Blood and Wine', enabled_in_lua: true },
    { app_id: '378648', name: 'The Witcher 3: Wild Hunt - Hearts of Stone', enabled_in_lua: true },
  ],
  '2050650': [
    { app_id: '2109300', name: 'Resident Evil 4 Separate Ways', enabled_in_lua: true },
  ],
  '227300': [
    { app_id: '1923410', name: 'Euro Truck Simulator 2 - West Balkans', enabled_in_lua: true },
    { app_id: '1209460', name: 'Euro Truck Simulator 2 - Iberia', enabled_in_lua: false },
  ],
}

async function mockFallback<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  await new Promise((r) => setTimeout(r, 90))
  if (cmd === 'init') {
    return {
      cache_dir: 'C:\\Users\\Guestiyy\\AppData\\Local\\NopusLauncher',
      depotkeys_count: 288381,
      infra: {
        steam_found: true,
        steam_path: 'C:\\Program Files (x86)\\Steam',
        dwmapi_present: true,
        xinput_present: true,
        core_dll_present: true,
        toml_present: true,
        lua_dir_present: true,
        ready: true,
      },
      installed_games: [
        { app_id: '730', name: 'Counter-Strike 2', install_dir: 'Counter-Strike Global Offensive', size_on_disk: 38000000000 },
      ],
      lua_games: [
        { app_id: '1091500', file_name: '1091500.lua', depot_count: 4, active_depots: ['1091500', '2138330'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1245620', file_name: '1245620.lua', depot_count: 3, active_depots: ['1245620', '2778580'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1174180', file_name: '1174180.lua', depot_count: 2, active_depots: ['1174180'], installed_on_system: false, in_depotkeys: true },
        { app_id: '271590', file_name: '271590.lua', depot_count: 2, active_depots: ['271590'], installed_on_system: false, in_depotkeys: true },
        { app_id: '2358720', file_name: '2358720.lua', depot_count: 2, active_depots: ['2358720'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1593500', file_name: '1593500.lua', depot_count: 2, active_depots: ['1593500'], installed_on_system: false, in_depotkeys: true },
        { app_id: '292030', file_name: '292030.lua', depot_count: 3, active_depots: ['292030', '378649', '378648'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1086940', file_name: '1086940.lua', depot_count: 2, active_depots: ['1086940'], installed_on_system: false, in_depotkeys: true },
      ],
    } as T
  }
  if (cmd === 'get_store_featured') {
    return {
      ok: true,
      featured: SYSTEM_CATALOG.slice(0, 8),
      new_releases: SYSTEM_CATALOG.slice(2, 12),
      top_sellers: SYSTEM_CATALOG.slice(0, 10),
      message: 'Steam mağazası yüklendi',
    } as T
  }
  if (cmd === 'search_store') {
    const q = String(args.query || '').toLowerCase()
    return SYSTEM_CATALOG.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.id.includes(q) ||
        g.genres.some((gn) => gn.toLowerCase().includes(q))
    ) as T
  }
  if (cmd === 'lookup_app') {
    const id = String(args.app_id || '1091500')
    const found = SYSTEM_CATALOG.find((g) => g.id === id)
    const dlcs = (GAME_DLCS[id] ?? []).map((d) => ({
      ...d,
      header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${d.app_id}/header.jpg`,
      has_key: true,
    }))
    return {
      ok: true,
      app_id: id,
      name: found?.name || `Steam App #${id}`,
      short_description: `${found?.name || 'Bu oyun'} NopusV3 sisteminde mevcuttur. Tek tıkla kütüphanenize ekleyebilir, DLC paketlerini yönetebilir ve Steam üzerinden indirebilirsiniz.`,
      header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      background: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/page_bg_generated_v6b.jpg`,
      developers: ['Steam Studio'],
      publishers: ['Steam Publishing'],
      release_date: '2024',
      price_text: found?.price_text || '$29.99',
      metacritic: 90,
      genres: found?.genres || ['Aksiyon', 'RYO'],
      screenshots: found?.screenshots || [
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_hero.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/capsule_616x353.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      ],
      movies: [],
      pc_requirements: {
        minimum: 'İşletim Sistemi: Windows 10 64-bit\nİşlemci: Intel Core i7-6700 / AMD Ryzen 5 1600\nBellek: 12 GB RAM\nEkran Kartı: NVIDIA GeForce GTX 1060 6GB / Radeon RX 580\nDepolama: 70 GB SSD',
        recommended: 'İşletim Sistemi: Windows 10/11 64-bit\nİşlemci: Intel Core i7-12700 / AMD Ryzen 7 7800X3D\nBellek: 16 GB RAM\nEkran Kartı: NVIDIA GeForce RTX 3070 / Radeon RX 6800 XT\nDepolama: 70 GB NVMe SSD',
      },
      dlc_ids: dlcs,
      matched_depots: [
        { depot_id: id, key: '0856170e60687e3639654046517fab3060863565fca9f1df9deddaea2c1d32f4' },
      ],
      installed_on_system: id === '730',
      in_lua: id !== '730',
      message: 'Bilgi alındı.',
    } as T
  }
  if (cmd === 'search_depotkeys') {
    const q = String(args.query || '7854')
    return [
      { depot_id: `${q}81`, key: '0856170e60687e3639654046517fab3060863565fca9f1df9deddaea2c1d32f4' },
      { depot_id: `${q}82`, key: '7d570cf5507c3821fb126d3122ab8254586dc07769d68e4e82534476d6d6f5e0' },
    ] as T
  }
  if (cmd === 'get_steam_profile') {
    return {
      ok: false,
      steam_id: '',
      account_name: '',
      persona_name: '',
      member_since: '',
      avatar_url: '',
      level: 0,
      friends: [],
    } as T
  }
  return { ok: true, message: `Nopus: ${cmd} tamamlandı.` } as T
}
