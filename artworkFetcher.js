function cleanSearchName(name) {
  return String(name || '')
    .replace(/[®™©]/g, '')
    .replace(/\.(exe|lnk|url|bat)$/i, '')
    .replace(/\s*-\s*\d+\.\d+\.\d+\.\d+.*$/i, '') // strip IP addresses like GMod - 93.113.57.24
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJson(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function searchSteamArtwork(cleanName) {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(cleanName)}&l=english&cc=US`;
  const data = await fetchJson(url, 5000);
  if (!data || !Array.isArray(data.items) || !data.items.length) return null;

  const targetLower = cleanName.toLowerCase();
  const best = data.items.find((it) => {
    const n = (it.name || '').toLowerCase().replace(/[®™©]/g, '');
    return n === targetLower || n.includes(targetLower) || targetLower.includes(n);
  }) || data.items[0];

  if (!best || !best.id) return null;

  // Verify name similarity so we don't match unrelated games for non-Steam apps
  const bestWords = (best.name || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  const queryWords = targetLower.replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  const overlap = queryWords.filter((w) => w.length > 1 && bestWords.includes(w)).length;
  if (queryWords.length > 0 && overlap === 0) return null;

  const appid = best.id;
  return {
    coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
    fallbackCoverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900_2x.jpg`,
    heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_hero.jpg`,
    source: 'steam'
  };
}

async function searchWebImages(query, limit = 6) {
  const url = `https://www.bing.com/images/async?q=${encodeURIComponent(query)}&first=1&count=${limit * 2}&qft=+filterui:aspect-wide+filterui:imagesize-large`;
  const html = await fetchText(url, 6000);
  if (!html) return [];

  const urls = [];
  const seen = new Set();
  const regex = /murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/gi;
  let match;
  while ((match = regex.exec(html)) !== null && urls.length < limit) {
    const imgUrl = match[1].replace(/\\u002f/gi, '/');
    if (seen.has(imgUrl)) continue;
    if (/\.(svg|ico|gif)(\?|$)/i.test(imgUrl)) continue;
    if (/tiktok|pinterest|shutterstock|gettyimages|istockphoto|alamy|depositphotos/i.test(imgUrl)) continue;
    seen.add(imgUrl);
    urls.push(imgUrl);
  }
  return urls;
}

async function fetchArtworkForItem(item) {
  const cleanName = cleanSearchName(item.name);
  if (!cleanName || cleanName.length < 2) return null;

  const isGame = item.category === 'Oyunlar';

  // 1. Try Steam Store official HD artwork for games first
  if (isGame) {
    const steamArt = await searchSteamArtwork(cleanName);
    if (steamArt) return steamArt;
  }

  // 2. Web image search (landscape HD cover/banner)
  const query = isGame
    ? `${cleanName} game key art wallpaper`
    : `${cleanName} software app banner dark`;

  let images = await searchWebImages(query, 5);
  if (!images.length && !isGame) {
    images = await searchWebImages(`${cleanName} logo wallpaper`, 4);
  }

  if (!images.length) return null;

  return {
    coverUrl: images[0],
    fallbackCoverUrl: images[1] || '',
    heroUrl: images[0],
    candidates: images,
    source: 'web'
  };
}

async function searchCoverCandidates(name, category = 'Oyunlar') {
  const cleanName = cleanSearchName(name);
  if (!cleanName) return [];

  const candidates = [];
  if (category === 'Oyunlar') {
    const steamArt = await searchSteamArtwork(cleanName);
    if (steamArt) {
      candidates.push(steamArt.coverUrl);
      if (steamArt.heroUrl) candidates.push(steamArt.heroUrl);
    }
  }

  const query = category === 'Oyunlar'
    ? `${cleanName} game wallpaper cover`
    : `${cleanName} app logo banner`;
  const webImgs = await searchWebImages(query, 6);
  for (const img of webImgs) {
    if (!candidates.includes(img)) candidates.push(img);
  }
  return candidates.slice(0, 8);
}

async function fetchSteamTrailer(item) {
  let appid = '';
  const m = String(item.target || '').match(/^steam:\/\/rungameid\/(\d+)/i);
  if (m) {
    appid = m[1];
  } else {
    const cleanName = cleanSearchName(item.name);
    if (cleanName) {
      const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(cleanName)}&l=english&cc=US`;
      const data = await fetchJson(url, 5000);
      if (data?.items?.length) appid = String(data.items[0].id);
    }
  }
  if (!appid) return null;

  const details = await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${appid}`, 6000);
  const movies = details?.[appid]?.data?.movies;
  if (!Array.isArray(movies) || !movies.length) return null;

  const first = movies[0];
  const videoUrl = first.mp4?.['480'] || first.mp4?.max || first.webm?.['480'] || first.webm?.max || '';
  return videoUrl ? { videoUrl, title: first.name || item.name } : null;
}

module.exports = {
  fetchArtworkForItem,
  searchCoverCandidates,
  fetchSteamTrailer
};
