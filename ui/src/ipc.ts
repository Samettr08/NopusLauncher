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

async function mockFallback<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  await new Promise((r) => setTimeout(r, 120))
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
        { app_id: '1091500', file_name: '1091500.lua', depot_count: 4, active_depots: ['1091500', '1091501', '2138330'], installed_on_system: false },
        { app_id: '1245620', file_name: '1245620.lua', depot_count: 3, active_depots: ['1245620', '1245621', '2778580'], installed_on_system: true },
      ],
    } as T
  }
  if (cmd === 'get_store_featured') {
    return {
      ok: true,
      featured: [
        {
          id: '1091500',
          name: 'Cyberpunk 2077',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg',
          large_capsule_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/capsule_616x353.jpg',
          price_text: '$29.99',
          discount_percent: 50,
          in_depotkeys: true,
        },
        {
          id: '1245620',
          name: 'ELDEN RING',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg',
          large_capsule_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/capsule_616x353.jpg',
          price_text: '$59.99',
          discount_percent: 0,
          in_depotkeys: true,
        },
      ],
      new_releases: [
        {
          id: '2358720',
          name: 'Black Myth: Wukong',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2358720/header.jpg',
          large_capsule_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2358720/header.jpg',
          price_text: '$59.99',
          discount_percent: 0,
          in_depotkeys: true,
        },
        {
          id: '730',
          name: 'Counter-Strike 2',
          header_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg',
          large_capsule_image: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg',
          price_text: 'Ücretsiz',
          discount_percent: 0,
          in_depotkeys: false,
        },
      ],
      top_sellers: [],
      message: 'Önizleme mağazası',
    } as T
  }
  if (cmd === 'lookup_app') {
    const id = String(args.app_id || '1091500')
    return {
      ok: true,
      app_id: id,
      name: id === '1245620' ? 'ELDEN RING' : id === '730' ? 'Counter-Strike 2' : 'Cyberpunk 2077',
      short_description: 'Açık dünya aksiyon-macera RPG deneyimi. NopusLauncher ile tek tıkla kütüphanenize ekleyin ve DLC paketlerini yönetin.',
      header_image: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      background: '',
      developers: ['CD PROJEKT RED'],
      publishers: ['CD PROJEKT RED'],
      release_date: '10 Ara 2020',
      price_text: '$59.99',
      metacritic: 86,
      genres: ['RYO', 'Aksiyon'],
      screenshots: [
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      ],
      movies: [],
      pc_requirements: {
        minimum: 'İşletim Sistemi: 64-bit Windows 10\nİşlemci: Core i7-6700 veya Ryzen 5 1600\nBellek: 12 GB RAM\nEkran Kartı: GeForce GTX 1060 6GB veya Radeon RX 580 8GB\nDepolama: 70 GB SSD',
        recommended: 'İşletim Sistemi: 64-bit Windows 10/11\nİşlemci: Core i7-12700 veya Ryzen 7 7800X3D\nBellek: 16 GB RAM\nEkran Kartı: GeForce RTX 2060 SUPER veya Radeon RX 5700 XT\nDepolama: 70 GB NVMe SSD',
      },
      dlc_ids: [
        { app_id: '2138330', has_key: true, enabled_in_lua: true },
        { app_id: '2138331', has_key: true, enabled_in_lua: false },
      ],
      matched_depots: [
        { depot_id: `${id}`, key: '0856170e60687e3639654046517fab3060863565fca9f1df9deddaea2c1d32f4' },
      ],
      installed_on_system: id === '730' || id === '1245620',
      in_lua: id !== '730',
      message: 'Steam bilgisi alındı.',
    } as T
  }
  if (cmd === 'search_depotkeys') {
    const q = String(args.query || '7854')
    return [
      { depot_id: `${q}81`, key: '0856170e60687e3639654046517fab3060863565fca9f1df9deddaea2c1d32f4' },
      { depot_id: `${q}82`, key: '7d570cf5507c3821fb126d3122ab8254586dc07769d68e4e82534476d6d6f5e0' },
    ] as T
  }
  return { ok: true, message: `Önizleme modu: ${cmd}` } as T
}
