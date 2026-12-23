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
    cb(payload)
  }
}

export function callNopus<T = unknown>(
  cmd: string,
  args: Record<string, unknown> = {}
): Promise<T> {
  if (!window.ipc) {
    return mockFallback<T>(cmd, args)
  }
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  return new Promise<T>((resolve) => {
    pending.set(id, (val) => resolve(val as T))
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

const MOCK_CATALOG = [
  { id: '1091500', name: 'Cyberpunk 2077', price_text: '$29.99', discount_percent: 50, in_depotkeys: true },
  { id: '1245620', name: 'ELDEN RING', price_text: '$59.99', discount_percent: 0, in_depotkeys: true },
  { id: '2358720', name: 'Black Myth: Wukong', price_text: '$59.99', discount_percent: 0, in_depotkeys: true },
  { id: '271590', name: 'Grand Theft Auto V', price_text: '$14.99', discount_percent: 50, in_depotkeys: true },
  { id: '1174180', name: 'Red Dead Redemption 2', price_text: '$19.79', discount_percent: 67, in_depotkeys: true },
  { id: '1086940', name: "Baldur's Gate 3", price_text: '$47.99', discount_percent: 20, in_depotkeys: true },
  { id: '1938090', name: 'Call of Duty®', price_text: '$69.99', discount_percent: 0, in_depotkeys: true },
  { id: '1145360', name: 'Hades', price_text: '$9.99', discount_percent: 60, in_depotkeys: true },
  { id: '227300', name: 'Euro Truck Simulator 2', price_text: '$4.99', discount_percent: 75, in_depotkeys: true },
  { id: '1817070', name: 'Marvel’s Spider-Man Remastered', price_text: '$35.99', discount_percent: 40, in_depotkeys: true },
  { id: '730', name: 'Counter-Strike 2', price_text: 'Ücretsiz', discount_percent: 0, in_depotkeys: false },
  { id: '570', name: 'Dota 2', price_text: 'Ücretsiz', discount_percent: 0, in_depotkeys: false },
].map((g) => ({
  ...g,
  header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`,
  large_capsule_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.id}/capsule_616x353.jpg`,
}))

async function mockFallback<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  await new Promise((r) => setTimeout(r, 100))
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
        { app_id: '1091500', file_name: '1091500.lua', depot_count: 4, active_depots: ['1091500', '1091501', '2138330'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1245620', file_name: '1245620.lua', depot_count: 3, active_depots: ['1245620', '1245621', '2778580'], installed_on_system: false, in_depotkeys: true },
        { app_id: '271590', file_name: '271590.lua', depot_count: 2, active_depots: ['271590'], installed_on_system: false, in_depotkeys: true },
        { app_id: '1174180', file_name: '1174180.lua', depot_count: 2, active_depots: ['1174180'], installed_on_system: false, in_depotkeys: true },
      ],
    } as T
  }
  if (cmd === 'get_store_featured') {
    return {
      ok: true,
      featured: MOCK_CATALOG.slice(0, 6),
      new_releases: MOCK_CATALOG.slice(2, 10),
      top_sellers: MOCK_CATALOG.slice(4, 12),
      message: 'Önizleme mağazası',
    } as T
  }
  if (cmd === 'search_store') {
    const q = String(args.query || '').toLowerCase()
    return MOCK_CATALOG.filter((g) => g.name.toLowerCase().includes(q) || g.id.includes(q)) as T
  }
  if (cmd === 'lookup_app') {
    const id = String(args.app_id || '1091500')
    const found = MOCK_CATALOG.find((g) => g.id === id)
    return {
      ok: true,
      app_id: id,
      name: found?.name || `Steam App #${id}`,
      short_description: 'NopusV2 ile kütüphanenize tek tıkla ekleyin, DLC paketlerini yönetin ve oynayın.',
      header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      background: '',
      developers: ['Steam Studio'],
      publishers: ['Steam Publishing'],
      release_date: '2024',
      price_text: found?.price_text || '$29.99',
      metacritic: 89,
      genres: ['Aksiyon', 'RYO'],
      screenshots: [
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/capsule_616x353.jpg`,
      ],
      movies: [],
      pc_requirements: {
        minimum: 'İşletim Sistemi: Windows 10 64-bit\nİşlemci: Core i7-6700 / Ryzen 5 1600\nBellek: 12 GB RAM\nEkran Kartı: GTX 1060 6GB / RX 580\nDepolama: 70 GB SSD',
        recommended: 'İşletim Sistemi: Windows 10/11 64-bit\nİşlemci: Core i7-12700 / Ryzen 7 7800X3D\nBellek: 16 GB RAM\nEkran Kartı: RTX 3070 / RX 6800 XT\nDepolama: 70 GB NVMe SSD',
      },
      dlc_ids: [
        {
          app_id: '2138330',
          name: 'Phantom Liberty Expansion',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2138330/header.jpg',
          has_key: true,
          enabled_in_lua: true,
        },
        {
          app_id: '2778580',
          name: 'Shadow of the Erdtree',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2778580/header.jpg',
          has_key: true,
          enabled_in_lua: false,
        },
      ],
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
  return { ok: true, message: `NopusV2: ${cmd} tamamlandı.` } as T
}
