const state = {
  data: {
    settings: {
      heroVideoPath: '',
      muted: true,
      autoPlayHoverVideo: true,
      cardSize: 'medium',
      minimizeOnLaunch: false
    },
    categories: ['Tümü', 'Oyunlar', 'Uygulamalar', 'Geliştirme', 'Araçlar', 'Favoriler'],
    items: []
  },
  activeCategory: 'Tümü',
  searchQuery: '',
  sortBy: 'recent',
  selectedId: null,
  tempIconDataUrl: ''
};

const els = {
  categoryNav: document.getElementById('categoryNav'),
  cardsGrid: document.getElementById('cardsGrid'),
  emptyState: document.getElementById('emptyState'),
  searchInput: document.getElementById('searchInput'),
  sortSelect: document.getElementById('sortSelect'),
  sectionHeading: document.getElementById('sectionHeading'),
  sectionCount: document.getElementById('sectionCount'),
  statTotal: document.getElementById('statTotal'),
  heroStage: document.getElementById('heroStage'),
  ambientCanvas: document.getElementById('ambientCanvas'),
  heroImage: document.getElementById('heroImage'),
  heroVideo: document.getElementById('heroVideo'),
  heroBadge: document.getElementById('heroBadge'),
  heroStats: document.getElementById('heroStats'),
  heroTitle: document.getElementById('heroTitle'),
  heroSubtitle: document.getElementById('heroSubtitle'),
  btnHeroLaunch: document.getElementById('btnHeroLaunch'),
  btnHeroEdit: document.getElementById('btnHeroEdit'),
  btnHeroFavorite: document.getElementById('btnHeroFavorite'),
  btnToggleMute: document.getElementById('btnToggleMute'),
  itemModalBackdrop: document.getElementById('itemModalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  itemForm: document.getElementById('itemForm'),
  editItemId: document.getElementById('editItemId'),
  inputTarget: document.getElementById('inputTarget'),
  inputName: document.getElementById('inputName'),
  inputCategory: document.getElementById('inputCategory'),
  inputVideo: document.getElementById('inputVideo'),
  inputCover: document.getElementById('inputCover'),
  btnDeleteItem: document.getElementById('btnDeleteItem'),
  settingsModalBackdrop: document.getElementById('settingsModalBackdrop'),
  inputHeroVideo: document.getElementById('inputHeroVideo'),
  chkHoverVideo: document.getElementById('chkHoverVideo'),
  chkMinimizeOnLaunch: document.getElementById('chkMinimizeOnLaunch'),
  toastContainer: document.getElementById('toastContainer'),
  systemDrawerBackdrop: document.getElementById('systemDrawerBackdrop'),
  topCpuBadge: document.getElementById('topCpuBadge'),
  topBatBadge: document.getElementById('topBatBadge'),
  sidebarDevices: document.getElementById('sidebarDevices'),
  devicesList: document.getElementById('devicesList'),
  volumeLabel: document.getElementById('volumeLabel'),
  sysVolumeSlider: document.getElementById('sysVolumeSlider'),
  btnSysMute: document.getElementById('btnSysMute'),
  sysMuteIcon: document.getElementById('sysMuteIcon'),
  uptimeLabel: document.getElementById('uptimeLabel'),
  teleCpuVal: document.getElementById('teleCpuVal'),
  teleCpuBar: document.getElementById('teleCpuBar'),
  teleCpuMeta: document.getElementById('teleCpuMeta'),
  teleRamVal: document.getElementById('teleRamVal'),
  teleRamBar: document.getElementById('teleRamBar'),
  teleRamMeta: document.getElementById('teleRamMeta'),
  teleGpuCard: document.getElementById('teleGpuCard'),
  teleGpuVal: document.getElementById('teleGpuVal'),
  teleGpuBar: document.getElementById('teleGpuBar'),
  teleGpuMeta: document.getElementById('teleGpuMeta'),
  teleDiskVal: document.getElementById('teleDiskVal'),
  teleDiskBar: document.getElementById('teleDiskBar'),
  teleDiskMeta: document.getElementById('teleDiskMeta'),
  powerPlansList: document.getElementById('powerPlansList')
};

function toMediaUrl(filePath) {
  if (!filePath) return '';
  if (/^https?:\/\//i.test(filePath) || /^data:/i.test(filePath)) return filePath;
  return `media://load?path=${encodeURIComponent(filePath)}`;
}

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2800);
}

function formatPlaytime(mins) {
  const m = Number(mins) || 0;
  if (m <= 0) return '';
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}s ${rem}dk` : `${h}s`;
}

function applyAccentColor(hex) {
  const color = hex || '#2563EB';
  const r = parseInt(color.slice(1, 3), 16) || 37;
  const g = parseInt(color.slice(3, 5), 16) || 99;
  const b = parseInt(color.slice(5, 7), 16) || 235;
  document.documentElement.style.setProperty('--accent', color);
  document.documentElement.style.setProperty('--accent-hover', `rgb(${Math.min(255, r + 22)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 22)})`);
  document.documentElement.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
}

function formatRelativeTime(iso) {
  if (!iso) return 'Henüz açılmadı';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Az önce';
  if (mins < 60) return `${mins} dk önce`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} sa önce`;
  const days = Math.floor(hrs / 24);
  return `${days} gün önce`;
}

async function persist() {
  await window.kinetix.saveLibrary(state.data);
}

function getFilteredItems() {
  let list = [...state.data.items];

  if (state.activeCategory === 'Favoriler') {
    list = list.filter((item) => item.favorite);
  } else if (state.activeCategory !== 'Tümü') {
    list = list.filter((item) => item.category === state.activeCategory);
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }

  if (state.sortBy === 'recent') {
    list.sort((a, b) => {
      const ta = a.lastLaunched ? new Date(a.lastLaunched).getTime() : 0;
      const tb = b.lastLaunched ? new Date(b.lastLaunched).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return a.name.localeCompare(b.name, 'tr');
    });
  } else if (state.sortBy === 'popular') {
    list.sort((a, b) => (b.launchCount || 0) - (a.launchCount || 0) || a.name.localeCompare(b.name, 'tr'));
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }

  return list;
}

function getCategoryIcon(cat) {
  const map = {
    'Tümü': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
    'Oyunlar': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/></svg>`,
    'Uygulamalar': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>`,
    'Geliştirme': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
    'Araçlar': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
    'Favoriler': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    'Klipler': `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`
  };
  return map[cat] || map['Tümü'];
}

function renderSidebar() {
  const categories = [...state.data.categories];
  if (!categories.includes('Klipler')) categories.push('Klipler');
  els.categoryNav.innerHTML = '';

  for (const cat of categories) {
    let count = '';
    if (cat === 'Tümü') count = state.data.items.length;
    else if (cat === 'Favoriler') count = state.data.items.filter((i) => i.favorite).length;
    else if (cat === 'Klipler') count = state.clipsCount != null ? state.clipsCount : '';
    else count = state.data.items.filter((i) => i.category === cat).length;

    const btn = document.createElement('button');
    btn.className = `nav-item${state.activeCategory === cat ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="nav-item-left">${getCategoryIcon(cat)}<span>${cat}</span></span>
      <span class="nav-count">${count}</span>
    `;
    btn.addEventListener('click', () => {
      state.activeCategory = cat;
      renderAll();
    });
    els.categoryNav.appendChild(btn);
  }

  els.statTotal.textContent = String(state.data.items.length);
}

function updateHero(item) {
  const heroVideoPath = item?.videoPath || state.data.settings.heroVideoPath || '';
  const heroImageUrl = item?.heroUrl || item?.coverUrl || '';

  if (heroVideoPath) {
    const src = toMediaUrl(heroVideoPath);
    if (els.heroVideo.dataset.src !== src) {
      els.heroVideo.dataset.src = src;
      els.heroVideo.src = src;
      els.heroVideo.muted = state.data.settings.muted !== false;
      els.heroVideo.play().catch(() => {});
    }
    els.heroVideo.classList.remove('hidden');
    els.heroImage.classList.add('hidden');
    els.btnToggleMute.classList.remove('hidden');
  } else {
    els.heroVideo.pause();
    els.heroVideo.removeAttribute('src');
    els.heroVideo.dataset.src = '';
    els.heroVideo.classList.add('hidden');
    els.btnToggleMute.classList.add('hidden');

    if (heroImageUrl) {
      els.heroImage.src = toMediaUrl(heroImageUrl);
      els.heroImage.onerror = () => els.heroImage.classList.add('hidden');
      els.heroImage.classList.remove('hidden');
    } else {
      els.heroImage.classList.add('hidden');
    }
  }

  if (!item) {
    els.heroBadge.textContent = 'KINETIX · ASBACKDEV';
    els.heroStats.textContent = '';
    els.heroTitle.textContent = 'Tüm oyunların ve uygulamaların tek merkezde.';
    els.heroSubtitle.textContent =
      'Steam oyunlarını ve Windows uygulamalarını tek tıkla tara, kartlara kendi MP4 videolarını ekle ve anında başlat.';
    els.btnHeroLaunch.classList.add('hidden');
    els.btnHeroEdit.classList.add('hidden');
    els.btnHeroFavorite.classList.add('hidden');
    return;
  }

  els.heroBadge.textContent = item.category || 'Uygulama';
  const launches = item.launchCount || 0;
  const pt = formatPlaytime(item.playtimeMinutes);
  els.heroStats.textContent = `${launches} kez açıldı${pt ? ` · ${pt} oynandı` : ''} · ${formatRelativeTime(item.lastLaunched)}`;
  els.heroTitle.textContent = item.name;
  els.heroSubtitle.textContent = item.target;

  els.btnHeroLaunch.classList.remove('hidden');
  els.btnHeroEdit.classList.remove('hidden');
  els.btnHeroFavorite.classList.remove('hidden');
  els.btnHeroFavorite.classList.toggle('is-fav', Boolean(item.favorite));
}

async function launchItem(item) {
  if (!item) return;
  showToast(`${item.name} başlatılıyor...`);
  const res = await window.kinetix.launchItem(item);
  if (!res.ok) {
    showToast(`Açılamadı: ${res.error || 'Bilinmeyen hata'}`);
    return;
  }
  state.data = await window.kinetix.getLibrary();
  renderAll();
}

async function toggleFavorite(item) {
  const target = state.data.items.find((x) => x.id === item.id);
  if (!target) return;
  target.favorite = !target.favorite;
  await persist();
  renderAll();
  showToast(target.favorite ? `${target.name} favorilere eklendi.` : `${target.name} favorilerden çıkarıldı.`);
}

function renderGrid() {
  const clipsView = document.getElementById('clipsView');
  if (state.activeCategory === 'Klipler') {
    els.sectionHeading.textContent = 'Oyun Klipleri';
    els.cardsGrid.classList.add('hidden');
    els.emptyState.classList.add('hidden');
    clipsView.classList.remove('hidden');
    renderClipsGallery();
    return;
  }

  clipsView.classList.add('hidden');
  els.cardsGrid.classList.remove('hidden');

  const items = getFilteredItems();
  els.sectionHeading.textContent = state.searchQuery ? `"${state.searchQuery}" sonuçları` : state.activeCategory;
  els.sectionCount.textContent = `${items.length} öğe`;

  els.cardsGrid.className = `cards-grid size-${state.data.settings.cardSize || 'medium'}`;
  els.cardsGrid.innerHTML = '';

  if (!items.length) {
    els.emptyState.classList.remove('hidden');
    if (!state.data.items.length) {
      updateHero(null);
    }
    return;
  }

  els.emptyState.classList.add('hidden');

  if (!state.selectedId || !items.some((x) => x.id === state.selectedId)) {
    state.selectedId = items[0].id;
  }

  const selectedItem = state.data.items.find((x) => x.id === state.selectedId) || items[0];
  updateHero(selectedItem);

  items.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = `app-card${item.id === state.selectedId ? ' selected' : ''}`;
    card.style.animationDelay = `${Math.min(index * 24, 240)}ms`;

    const hasCover = Boolean(item.coverUrl);
    const hasVideo = Boolean(item.videoPath);
    const monogram = (item.name || '?').slice(0, 2).toUpperCase();

    let mediaMarkup = '';
    if (hasCover) {
      mediaMarkup = `<img class="card-cover" src="${toMediaUrl(item.coverUrl)}" alt="${item.name}" loading="lazy" />`;
    } else if (item.iconDataUrl) {
      mediaMarkup = `<div class="card-icon-stage"><img class="card-native-icon" src="${item.iconDataUrl}" alt="${item.name}" /></div>`;
    } else {
      mediaMarkup = `<div class="card-icon-stage"><div class="card-monogram">${monogram}</div></div>`;
    }

    if (hasVideo) {
      mediaMarkup += `<video class="card-video" muted loop playsinline preload="none" data-src="${toMediaUrl(item.videoPath)}"></video>`;
    }

    card.innerHTML = `
      <div class="card-media">
        ${mediaMarkup}
        <div class="card-badges">
          ${hasVideo ? '<span class="pill-video">VIDEO</span>' : ''}
        </div>
        <div class="card-quick-actions">
          <button class="card-action-btn btn-card-fav${item.favorite ? ' fav-active' : ''}" title="Favori">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="${item.favorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>
          </button>
          <button class="card-action-btn btn-card-edit" title="Düzenle / Video Ekle">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
            </svg>
          </button>
          <button class="card-action-btn btn-card-play" title="Başlat">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 4l15 8-15 8V4z"/>
            </svg>
          </button>
        </div>
      </div>
      <div class="card-body">
        <div class="card-title-row">
          <div class="card-title" title="${item.name}">${item.name}</div>
        </div>
        <div class="card-meta">
          <span>${item.category || 'Genel'}</span>
          <span>${formatPlaytime(item.playtimeMinutes) || (item.launchCount ? `${item.launchCount}x` : 'Yeni')}</span>
        </div>
      </div>
    `;

    const imgEl = card.querySelector('.card-cover');
    if (imgEl) {
      imgEl.addEventListener('error', () => {
        if (item.fallbackCoverUrl && imgEl.src !== item.fallbackCoverUrl) {
          imgEl.src = item.fallbackCoverUrl;
        } else {
          const mediaBox = card.querySelector('.card-media');
          imgEl.remove();
          const fallback = document.createElement('div');
          fallback.className = 'card-icon-stage';
          fallback.innerHTML = item.iconDataUrl
            ? `<img class="card-native-icon" src="${item.iconDataUrl}" alt="${item.name}" />`
            : `<div class="card-monogram">${monogram}</div>`;
          mediaBox.prepend(fallback);
        }
      });
    }

    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    });

    card.addEventListener('mouseenter', () => {
      if (hasVideo && state.data.settings.autoPlayHoverVideo !== false) {
        const vid = card.querySelector('.card-video');
        if (vid) {
          if (!vid.src) vid.src = vid.dataset.src;
          vid.play().then(() => card.classList.add('playing-video')).catch(() => {});
        }
      }
    });

    card.addEventListener('mouseleave', () => {
      if (hasVideo) {
        const vid = card.querySelector('.card-video');
        card.classList.remove('playing-video');
        if (vid) {
          vid.pause();
          vid.currentTime = 0;
        }
      }
    });

    card.addEventListener('click', () => {
      state.selectedId = item.id;
      document.querySelectorAll('.app-card.selected').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      updateHero(item);
    });

    card.addEventListener('dblclick', () => launchItem(item));

    card.querySelector('.btn-card-play').addEventListener('click', (e) => {
      e.stopPropagation();
      launchItem(item);
    });
    card.querySelector('.btn-card-edit').addEventListener('click', (e) => {
      e.stopPropagation();
      openItemModal(item);
    });
    card.querySelector('.btn-card-fav').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(item);
    });

    els.cardsGrid.appendChild(card);
  });
}

function renderAll() {
  renderSidebar();
  renderGrid();
}

function openItemModal(item = null) {
  state.tempIconDataUrl = item?.iconDataUrl || '';
  els.editItemId.value = item ? item.id : '';
  els.modalTitle.textContent = item ? `${item.name} — Düzenle` : 'Yeni Uygulama / Oyun Ekle';
  els.inputTarget.value = item?.target || '';
  els.inputName.value = item?.name || '';
  els.inputCategory.value = item?.category || 'Oyunlar';
  els.inputVideo.value = item?.videoPath || '';
  els.inputCover.value = item?.coverUrl || '';
  const sugBox = document.getElementById('coverSuggestions');
  if (sugBox) {
    sugBox.innerHTML = '';
    sugBox.classList.add('hidden');
  }
  els.btnDeleteItem.classList.toggle('hidden', !item);
  document.getElementById('btnUninstallItem').classList.toggle('hidden', !item);
  els.itemModalBackdrop.classList.remove('hidden');
  els.inputName.focus();
}

function closeItemModal() {
  els.itemModalBackdrop.classList.add('hidden');
}

function openSettingsModal() {
  els.inputHeroVideo.value = state.data.settings.heroVideoPath || '';
  els.chkHoverVideo.checked = state.data.settings.autoPlayHoverVideo !== false;
  els.chkMinimizeOnLaunch.checked = Boolean(state.data.settings.minimizeOnLaunch);
  document.getElementById('chkAutoGameMode').checked = Boolean(state.data.settings.autoGameModeOnLaunch);
  document.getElementById('chkMinimizeToTray').checked = Boolean(state.data.settings.minimizeToTray);
  document.getElementById('chkOpenAtLogin').checked = Boolean(state.data.settings.openAtLogin);
  document.getElementById('inputGeminiKey').value = state.data.settings.geminiApiKey || '';

  const currAccent = state.data.settings.accentColor || '#2563EB';
  document.querySelectorAll('.swatch-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.accent.toLowerCase() === currAccent.toLowerCase());
  });
  els.settingsModalBackdrop.classList.remove('hidden');
}

function closeSettingsModal() {
  els.settingsModalBackdrop.classList.add('hidden');
}

async function mergeScannedItems(newItems, sourceLabel) {
  const existingTargets = new Set(state.data.items.map((x) => (x.target || '').toLowerCase()));
  const existingIds = new Set(state.data.items.map((x) => x.id));
  const byName = new Map(state.data.items.map((x) => [(x.name || '').toLowerCase(), x]));
  let added = 0;
  let upgraded = 0;

  for (const item of newItems) {
    const tKey = (item.target || '').toLowerCase();
    const nKey = (item.name || '').toLowerCase();

    // If an item with the same name exists without cover art (e.g. plain .lnk), upgrade it with richer Xbox/Steam art & category
    const existingByName = byName.get(nKey);
    if (existingByName && !existingByName.coverUrl && item.coverUrl) {
      existingByName.coverUrl = item.coverUrl;
      existingByName.fallbackCoverUrl = item.fallbackCoverUrl || existingByName.fallbackCoverUrl;
      existingByName.heroUrl = item.heroUrl || existingByName.heroUrl;
      if (item.type === 'xbox' || item.type === 'steam') {
        existingByName.category = 'Oyunlar';
        existingByName.target = item.target;
        existingByName.tags = item.tags;
      }
      upgraded++;
      continue;
    }

    if (existingIds.has(item.id) || existingTargets.has(tKey) || existingByName) continue;
    state.data.items.push(item);
    existingIds.add(item.id);
    existingTargets.add(tKey);
    byName.set(nKey, item);
    added++;
  }

  if (added > 0 || upgraded > 0) {
    await persist();
    renderAll();
    const parts = [];
    if (added > 0) parts.push(`${added} yeni öğe eklendi`);
    if (upgraded > 0) parts.push(`${upgraded} öğe kapak görseliyle güncellendi`);
    showToast(`${sourceLabel}: ${parts.join(', ')}.`);
  } else {
    showToast(`${sourceLabel}: Yeni öğe bulunamadı (${newItems.length} zaten kayıtlı).`);
  }
}

async function handleScanSteam() {
  showToast('Steam, Xbox, Epic, Riot ve masaüstü oyunları taranıyor...');
  const games = await window.kinetix.scanSteam();
  await mergeScannedItems(games, 'Oyunlar');
  fetchMissingCovers(true);
}

async function handleScanApps() {
  showToast('Tüm Windows, Store ve masaüstü uygulamaları taranıyor...');
  const [games, apps] = await Promise.all([
    window.kinetix.scanSteam(),
    window.kinetix.scanApps()
  ]);
  await mergeScannedItems([...games, ...apps], 'Tam Tarama');
  fetchMissingCovers(true);
}

let isFetchingCovers = false;

async function fetchMissingCovers(silent = false) {
  if (isFetchingCovers) {
    if (!silent) showToast('Kapak görselleri zaten indiriliyor...');
    return;
  }
  const missing = state.data.items.filter((x) => !x.coverUrl && !x.coverFetchedAttempted);
  if (!missing.length) {
    if (!silent) showToast('Tüm öğelerin kapak görselleri zaten güncel.');
    return;
  }

  isFetchingCovers = true;
  if (!silent) showToast(`${missing.length} öğe için internetten kapak görseli aranıyor...`);

  let foundCount = 0;
  const concurrency = 4;
  let idx = 0;

  async function worker() {
    while (idx < missing.length) {
      const item = missing[idx++];
      try {
        const art = await window.kinetix.fetchArtwork({ name: item.name, category: item.category });
        item.coverFetchedAttempted = true;
        if (art && art.coverUrl) {
          item.coverUrl = art.coverUrl;
          item.fallbackCoverUrl = art.fallbackCoverUrl || '';
          item.heroUrl = art.heroUrl || art.coverUrl;
          foundCount++;
          if (foundCount % 3 === 0) {
            await persist();
            renderGrid();
          }
        }
      } catch {
        item.coverFetchedAttempted = true;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, missing.length) }, () => worker()));
  await persist();
  renderAll();
  isFetchingCovers = false;

  if (foundCount > 0) {
    showToast(`${foundCount} öğeye internetten kapak görseli eklendi.`);
  } else if (!silent) {
    showToast('Yeni kapak görseli bulunamadı.');
  }
}

async function handleScanFolder() {
  const res = await window.kinetix.scanFolder();
  if (!res) return;
  await mergeScannedItems(res.items || [], 'Klasör');
  fetchMissingCovers(true);
}

/* Smooth Ambient Motion Canvas */
function initAmbientCanvas() {
  const canvas = els.ambientCanvas;
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let mouseX = 0.5;
  let mouseY = 0.5;
  let t = 0;

  function resize() {
    const rect = els.heroStage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  els.heroStage.addEventListener('mousemove', (e) => {
    const rect = els.heroStage.getBoundingClientRect();
    mouseX = (e.clientX - rect.left) / Math.max(rect.width, 1);
    mouseY = (e.clientY - rect.top) / Math.max(rect.height, 1);
  });

  window.addEventListener('resize', resize);
  resize();

  const orbs = [
    { x: 0.72, y: 0.35, r: 240, speed: 0.004, color: 'rgba(37, 99, 235, 0.22)' },
    { x: 0.88, y: 0.72, r: 190, speed: 0.0055, color: 'rgba(59, 130, 246, 0.14)' },
    { x: 0.45, y: 0.22, r: 210, speed: 0.0032, color: 'rgba(161, 161, 170, 0.08)' }
  ];

  function draw() {
    t += 1;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0B0B0E';
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      const cx = (o.x + Math.sin(t * o.speed + i * 2) * 0.08 + (mouseX - 0.5) * 0.06) * width;
      const cy = (o.y + Math.cos(t * o.speed * 1.2 + i) * 0.1 + (mouseY - 0.5) * 0.06) * height;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, o.r);
      grad.addColorStop(0, o.color);
      grad.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, o.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (let row = 0; row < 5; row++) {
      ctx.beginPath();
      const baseY = height * (0.25 + row * 0.16);
      for (let x = 0; x <= width; x += 28) {
        const wave = Math.sin(x * 0.006 + t * 0.015 + row * 0.9) * 10;
        if (x === 0) ctx.moveTo(x, baseY + wave);
        else ctx.lineTo(x, baseY + wave);
      }
      ctx.stroke();
    }

    requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);
}

/* ================= SYSTEM & DEVICES CONTROL CENTER ================= */
const systemState = {
  audio: { volume: 50, muted: false },
  devicesData: null,
  metricsTimer: null,
  devicesTimer: null
};

function getBatteryLevelClass(pct) {
  if (pct <= 20) return 'low';
  if (pct <= 50) return 'mid';
  return 'good';
}

function getDeviceIconSvg(kind, size = 16) {
  const map = {
    mouse: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/></svg>`,
    headset: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>`,
    keyboard: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>`,
    gamepad: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/></svg>`,
    laptop: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>`,
    device: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="7" width="12" height="10" rx="2"/><path d="M22 11v2"/></svg>`
  };
  return map[kind] || map.device;
}

function getDeviceKindLabel(kind) {
  const labels = {
    mouse: 'Kablosuz Fare',
    headset: 'Kulaklık / Ses',
    keyboard: 'Kablosuz Klavye',
    gamepad: 'Oyun Kumandası',
    laptop: 'Sistem Pili',
    device: 'Bluetooth Cihaz'
  };
  return labels[kind] || 'Bluetooth Cihaz';
}

function formatUptime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}s ${m}dk` : `${m}dk`;
}

function renderAudioUI(volume, muted) {
  systemState.audio = { volume, muted };
  els.sysVolumeSlider.value = String(volume);
  els.volumeLabel.textContent = muted ? 'Sessiz' : `${volume}%`;
  els.sysMuteIcon.innerHTML = muted
    ? `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`
    : `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`;
}

async function refreshMetrics() {
  try {
    const m = await window.kinetix.getSystemMetrics();
    els.topCpuBadge.textContent = `CPU ${m.cpuPercent}%`;
    els.uptimeLabel.textContent = `Açık: ${formatUptime(m.uptimeSeconds)}`;

    els.teleCpuVal.textContent = `${m.cpuPercent}%`;
    els.teleCpuBar.style.width = `${m.cpuPercent}%`;
    els.teleCpuBar.className = `meter-fill ${m.cpuPercent > 85 ? 'low' : m.cpuPercent > 60 ? 'mid' : ''}`;
    els.teleCpuMeta.textContent = `${m.cpuCores} çekirdek · ${m.cpuModel}`;

    els.teleRamVal.textContent = `${m.ramPercent}%`;
    els.teleRamBar.style.width = `${m.ramPercent}%`;
    els.teleRamBar.className = `meter-fill ${m.ramPercent > 85 ? 'low' : m.ramPercent > 70 ? 'mid' : ''}`;
    els.teleRamMeta.textContent = `${m.ramUsedGb} / ${m.ramTotalGb} GB`;

    if (m.gpu) {
      els.teleGpuCard.classList.remove('hidden');
      els.teleGpuVal.textContent = `${m.gpu.utilization}% · ${m.gpu.temperature}°C`;
      els.teleGpuBar.style.width = `${m.gpu.utilization}%`;
      els.teleGpuBar.className = `meter-fill ${m.gpu.temperature > 82 ? 'low' : m.gpu.utilization > 75 ? 'mid' : ''}`;
      els.teleGpuMeta.textContent = `${m.gpu.name.replace(/^NVIDIA GeForce\s+/i, '')} · ${(m.gpu.memUsedMb / 1024).toFixed(1)}/${(m.gpu.memTotalMb / 1024).toFixed(1)} GB`;
    } else {
      els.teleGpuVal.textContent = 'Hazır';
      els.teleGpuMeta.textContent = 'GPU sensörü yok';
    }
  } catch {
    // Ignore transient telemetry errors
  }
}

async function refreshDevicesAndPower() {
  try {
    const data = await window.kinetix.getDevicesInfo();
    systemState.devicesData = data;

    const allBatDevices = [];
    for (const dev of data.devices || []) {
      allBatDevices.push({
        name: dev.name,
        kind: dev.kind,
        percent: dev.battery,
        sub: `${getDeviceKindLabel(dev.kind)}${dev.connected ? ' · Bağlı' : ' · Beklemede'}`
      });
    }
    if (data.laptop) {
      allBatDevices.push({
        name: data.laptop.name,
        kind: 'laptop',
        percent: data.laptop.percent,
        sub: data.laptop.charging ? 'Şarj Oluyor' : 'Pil Gücünde'
      });
    }

    if (allBatDevices.length > 0) {
      const first = allBatDevices[0];
      els.topBatBadge.textContent = `${first.name.split(' ')[0]} ${first.percent}%`;
    } else {
      els.topBatBadge.textContent = 'Sistem';
    }

    if (allBatDevices.length === 0) {
      els.sidebarDevices.innerHTML = `<div class="sidebar-dev-empty">Pil bildiren cihaz yok</div>`;
    } else {
      els.sidebarDevices.innerHTML = '';
      allBatDevices.slice(0, 3).forEach((d) => {
        const lvl = getBatteryLevelClass(d.percent);
        const row = document.createElement('div');
        row.className = 'sidebar-dev-item';
        row.title = `${d.name} (${d.percent}%) — Detaylar için tıkla`;
        row.innerHTML = `
          <div class="sidebar-dev-left">
            ${getDeviceIconSvg(d.kind, 14)}
            <span class="sidebar-dev-name">${d.name}</span>
          </div>
          <span class="sidebar-dev-pct bat-${lvl}">${d.percent}%</span>
        `;
        row.addEventListener('click', openSystemDrawer);
        els.sidebarDevices.appendChild(row);
      });
    }

    if (allBatDevices.length === 0) {
      els.devicesList.innerHTML = `<div class="sys-skeleton">Şu an pil bilgisi paylaşan kablosuz cihaz bulunamadı. Bluetooth fare veya kulaklığını bağlayıp yenileyebilirsin.</div>`;
    } else {
      els.devicesList.innerHTML = '';
      for (const d of allBatDevices) {
        const lvl = getBatteryLevelClass(d.percent);
        const card = document.createElement('div');
        card.className = 'device-card';
        card.innerHTML = `
          <div class="device-card-top">
            <div class="device-info">
              <div class="device-icon-box">${getDeviceIconSvg(d.kind, 16)}</div>
              <div style="min-width:0">
                <div class="device-name">${d.name}</div>
                <div class="device-sub">${d.sub}</div>
              </div>
            </div>
            <div class="device-pct bat-${lvl}">${d.percent}%</div>
          </div>
          <div class="meter-track">
            <div class="meter-fill ${lvl}" style="width:${d.percent}%"></div>
          </div>
        `;
        els.devicesList.appendChild(card);
      }
    }

    if (data.disk) {
      els.teleDiskVal.textContent = `${data.disk.percent}%`;
      els.teleDiskBar.style.width = `${data.disk.percent}%`;
      els.teleDiskBar.className = `meter-fill ${data.disk.percent > 88 ? 'low' : data.disk.percent > 75 ? 'mid' : ''}`;
      els.teleDiskMeta.textContent = `${data.disk.freeGb} GB boş / ${data.disk.totalGb} GB`;
    }

    const plans = data.powerPlans || [];
    if (plans.length) {
      els.powerPlansList.innerHTML = '';
      for (const plan of plans) {
        const btn = document.createElement('button');
        btn.className = `power-plan-btn${plan.active ? ' active' : ''}`;
        btn.textContent = plan.name;
        btn.addEventListener('click', async () => {
          const res = await window.kinetix.setPowerPlan(plan.guid);
          if (res?.ok) {
            showToast(`Güç planı: ${plan.name}`);
            refreshDevicesAndPower();
          } else {
            showToast('Güç planı değiştirilemedi.');
          }
        });
        els.powerPlansList.appendChild(btn);
      }
    } else {
      els.powerPlansList.innerHTML = `<div class="sys-skeleton">Güç planı okunamadı.</div>`;
    }
  } catch {
    // Ignore transient device scan errors
  }
}

async function refreshPings() {
  const grid = document.getElementById('pingGrid');
  if (!grid) return;
  try {
    const results = await window.kinetix.measurePings();
    grid.innerHTML = '';
    for (const r of results) {
      const cls = !r.ok ? 'bat-low' : r.ms <= 35 ? 'bat-good' : r.ms <= 75 ? 'bat-mid' : 'bat-low';
      const card = document.createElement('div');
      card.className = 'ping-card';
      card.innerHTML = `
        <span class="ping-label">${r.label}</span>
        <span class="ping-ms ${cls}">${r.ok ? `${r.ms} ms` : 'Zaman aşımı'}</span>
      `;
      grid.appendChild(card);
    }
  } catch {
    grid.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">Ping ölçülemedi.</div>`;
  }
}

async function refreshHeavyProcesses() {
  const box = document.getElementById('heavyProcsList');
  if (!box) return;
  try {
    const procs = await window.kinetix.getHeavyProcesses();
    if (!procs || !procs.length) {
      box.innerHTML = `<div class="sys-skeleton">Ağır arka plan uygulaması yok.</div>`;
      return;
    }
    box.innerHTML = '';
    for (const p of procs) {
      const row = document.createElement('div');
      row.className = 'proc-row';
      row.innerHTML = `
        <div class="proc-left">
          <span class="proc-name">${p.name}</span>
          <span class="proc-ram">${p.ramMb} MB</span>
        </div>
        <button class="proc-kill-btn">Kapat</button>
      `;
      row.querySelector('.proc-kill-btn').addEventListener('click', async () => {
        const res = await window.kinetix.killProcessByName(p.name);
        if (res?.ok) {
          showToast(`${p.name} kapatıldı (${p.ramMb} MB boşaltıldı).`);
          setTimeout(() => {
            refreshHeavyProcesses();
            refreshMetrics();
          }, 500);
        } else {
          showToast(`${p.name} kapatılamadı.`);
        }
      });
      box.appendChild(row);
    }
  } catch {
    box.innerHTML = `<div class="sys-skeleton">İşlemler okunamadı.</div>`;
  }
}

async function renderClipsGallery() {
  const grid = document.getElementById('clipsGrid');
  const summary = document.getElementById('clipsSummary');
  grid.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">Klipler taranıyor...</div>`;
  try {
    const clips = await window.kinetix.scanClips();
    state.clipsCount = clips.length;
    els.sectionCount.textContent = `${clips.length} klip`;
    summary.textContent = `${clips.length} video klibi bulundu (Videos / Captures / Medal / NVIDIA)`;
    renderSidebar();

    if (!clips.length) {
      grid.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">Henüz klip bulunamadı. "Klasör Ekle" ile oyun kliplerinin bulunduğu klasörü seçebilirsin.</div>`;
      return;
    }

    grid.innerHTML = '';
    for (const clip of clips) {
      const card = document.createElement('article');
      card.className = 'clip-card';
      const src = toMediaUrl(clip.path);
      card.innerHTML = `
        <div class="clip-thumb-wrap">
          <video muted loop playsinline preload="metadata" src="${src}#t=0.5"></video>
        </div>
        <div class="clip-card-body">
          <div style="min-width:0">
            <div class="clip-title" title="${clip.name}">${clip.name}</div>
            <div class="clip-meta">${clip.folder} · ${clip.sizeMb} MB</div>
          </div>
          <button class="proc-kill-btn btn-del-clip" title="Klibi Sil">Sil</button>
        </div>
      `;
      const vid = card.querySelector('video');
      card.addEventListener('mouseenter', () => vid.play().catch(() => {}));
      card.addEventListener('mouseleave', () => {
        vid.pause();
        vid.currentTime = 0.5;
      });
      card.addEventListener('click', () => {
        const playerBack = document.getElementById('clipPlayerBackdrop');
        const playerVid = document.getElementById('clipPlayerVideo');
        document.getElementById('clipPlayerTitle').textContent = clip.name;
        playerVid.src = src;
        playerBack.classList.remove('hidden');
      });
      card.querySelector('.btn-del-clip').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm(`"${clip.name}" klibi bilgisayardan kalıcı olarak silinsin mi?`)) return;
        const res = await window.kinetix.deleteClip(clip.path);
        if (res?.ok) {
          showToast('Klip silindi.');
          renderClipsGallery();
        }
      });
      grid.appendChild(card);
    }
  } catch {
    grid.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">Klipler yüklenemedi.</div>`;
  }
}

async function refreshStorageAnalysis() {
  try {
    const s = await window.kinetix.analyzeStorage();
    document.getElementById('storageTotalVal').textContent = `${s.totalMb} MB`;
    document.getElementById('storGameCacheVal').textContent = `${s.gameCacheMb} MB`;
    document.getElementById('storOrphanVal').textContent = `${s.orphanMb} MB (${(s.orphanGames || []).length})`;
    document.getElementById('storTempVal').textContent = `${s.tempMb} MB`;
    document.getElementById('storShaderVal').textContent = `${s.shaderMb} MB`;
    document.getElementById('storCrashVal').textContent = `${s.crashMb} MB`;
    document.getElementById('storRecycleVal').textContent = `${s.recycleMb} MB`;
  } catch {}
}

async function openSystemDrawer() {
  els.systemDrawerBackdrop.classList.remove('hidden');
  refreshMetrics();
  window.kinetix.getAudioState().then((a) => {
    if (a) renderAudioUI(a.volume, a.muted);
  });
  refreshDevicesAndPower();
  refreshPings();
  refreshHeavyProcesses();
  refreshStorageAnalysis();
}

function closeSystemDrawer() {
  els.systemDrawerBackdrop.classList.add('hidden');
}

function startSystemPolling() {
  refreshMetrics();
  refreshDevicesAndPower();
  window.kinetix.getAudioState().then((a) => {
    if (a) renderAudioUI(a.volume, a.muted);
  });

  systemState.metricsTimer = setInterval(refreshMetrics, 3000);
  systemState.devicesTimer = setInterval(refreshDevicesAndPower, 30000);
}

/* Bind UI Events */
function bindEvents() {
  document.getElementById('btnMinimize').addEventListener('click', () => window.kinetix.minimizeWindow());
  document.getElementById('btnMaximize').addEventListener('click', () => window.kinetix.maximizeWindow());
  document.getElementById('btnClose').addEventListener('click', () => window.kinetix.closeWindow());

  document.getElementById('btnAddItem').addEventListener('click', () => openItemModal());
  document.getElementById('emptyAddManual').addEventListener('click', () => openItemModal());
  document.getElementById('btnScanSteam').addEventListener('click', handleScanSteam);
  document.getElementById('emptyScanSteam').addEventListener('click', handleScanSteam);
  document.getElementById('btnScanApps').addEventListener('click', handleScanApps);
  document.getElementById('emptyScanApps').addEventListener('click', handleScanApps);
  document.getElementById('btnScanFolder').addEventListener('click', handleScanFolder);
  document.getElementById('btnFetchCovers').addEventListener('click', () => {
    // Allow re-trying items without coverUrl when clicked manually
    state.data.items.forEach((x) => {
      if (!x.coverUrl) x.coverFetchedAttempted = false;
    });
    fetchMissingCovers(false);
  });

  document.getElementById('btnCloseModal').addEventListener('click', closeItemModal);
  document.getElementById('btnCancelModal').addEventListener('click', closeItemModal);
  els.itemModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.itemModalBackdrop) closeItemModal();
  });

  document.getElementById('btnSettings').addEventListener('click', openSettingsModal);
  document.getElementById('btnCloseSettings').addEventListener('click', closeSettingsModal);
  els.settingsModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.settingsModalBackdrop) closeSettingsModal();
  });

  document.getElementById('btnSystemPanel').addEventListener('click', openSystemDrawer);
  document.getElementById('btnSidebarSys').addEventListener('click', openSystemDrawer);
  document.getElementById('btnCloseSystemDrawer').addEventListener('click', closeSystemDrawer);
  els.systemDrawerBackdrop.addEventListener('click', (e) => {
    if (e.target === els.systemDrawerBackdrop) closeSystemDrawer();
  });
  document.getElementById('btnRefreshDevices').addEventListener('click', () => {
    showToast('Cihaz pilleri yenileniyor...');
    refreshDevicesAndPower();
  });
  document.getElementById('btnOpenBluetooth').addEventListener('click', () => {
    window.kinetix.runSystemAction('bluetooth');
  });

  // System Drawer Tab Switching
  document.querySelectorAll('.drawer-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.drawerTab;
      document.querySelectorAll('.drawer-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.drawer-pane').forEach((p) => {
        p.classList.toggle('hidden', p.dataset.drawerPane !== targetTab);
      });
      if (targetTab === 'storage') refreshStorageAnalysis();
      if (targetTab === 'boost') {
        refreshPings();
        refreshHeavyProcesses();
      }
    });
  });

  document.getElementById('btnAnalyzeStorage').addEventListener('click', () => {
    showToast('Depolama analiz ediliyor...');
    refreshStorageAnalysis();
  });

  document.getElementById('btnRunStorageClean').addEventListener('click', async () => {
    showToast('Eski oyun önbellekleri ve depolama temizleniyor...');
    const res = await window.kinetix.optimizeStorage({
      temp: true,
      shader: true,
      crash: true,
      gameCache: true,
      orphans: true,
      recycle: true
    });
    if (res?.ok) {
      showToast(`Temizlik tamamlandı: ${res.freedMb} MB (${res.deletedFiles} dosya) + Geri Dönüşüm Kutusu boşaltıldı.`);
      refreshStorageAnalysis();
      refreshDevicesAndPower();
    }
  });

  // AI Assistant Panel
  const aiBackdrop = document.getElementById('aiDrawerBackdrop');
  const aiMessages = document.getElementById('aiMessages');
  const aiInput = document.getElementById('aiInput');

  function appendAiBubble(text, role) {
    const div = document.createElement('div');
    div.className = `ai-msg ${role}`;
    div.innerHTML = String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    aiMessages.appendChild(div);
    aiMessages.scrollTop = aiMessages.scrollHeight;
  }

  async function sendAiPrompt(promptText) {
    const clean = String(promptText || '').trim();
    if (!clean) return;
    appendAiBubble(clean, 'user');
    aiInput.value = '';
    const res = await window.kinetix.askAi(clean);
    if (res?.reply) appendAiBubble(res.reply, 'bot');
    if (res?.action?.type === 'launch') {
      const targetItem = state.data.items.find((x) => x.id === res.action.itemId);
      if (targetItem) launchItem(targetItem);
    } else if (res?.action?.type === 'highlight') {
      state.selectedId = res.action.itemId;
      renderGrid();
    }
  }

  document.getElementById('btnAiPanel').addEventListener('click', () => {
    aiBackdrop.classList.remove('hidden');
    aiInput.focus();
  });
  document.getElementById('btnCloseAiDrawer').addEventListener('click', () => aiBackdrop.classList.add('hidden'));
  aiBackdrop.addEventListener('click', (e) => {
    if (e.target === aiBackdrop) aiBackdrop.classList.add('hidden');
  });
  document.getElementById('aiForm').addEventListener('submit', (e) => {
    e.preventDefault();
    sendAiPrompt(aiInput.value);
  });
  document.querySelectorAll('.ai-chip').forEach((chip) => {
    chip.addEventListener('click', () => sendAiPrompt(chip.dataset.aiPrompt));
  });

  // Clips Gallery Controls
  document.getElementById('btnRefreshClips').addEventListener('click', renderClipsGallery);
  document.getElementById('btnAddClipsFolder').addEventListener('click', async () => {
    const folder = await window.kinetix.pickClipsFolder();
    if (!folder) return;
    if (!Array.isArray(state.data.settings.clipsFolders)) state.data.settings.clipsFolders = [];
    if (!state.data.settings.clipsFolders.includes(folder)) {
      state.data.settings.clipsFolders.push(folder);
      await persist();
    }
    showToast('Klip klasörü eklendi.');
    renderClipsGallery();
  });

  const closeClipPlayer = () => {
    const vid = document.getElementById('clipPlayerVideo');
    vid.pause();
    vid.removeAttribute('src');
    document.getElementById('clipPlayerBackdrop').classList.add('hidden');
  };
  document.getElementById('btnCloseClipPlayer').addEventListener('click', closeClipPlayer);
  document.getElementById('clipPlayerBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'clipPlayerBackdrop') closeClipPlayer();
  });

  // Accent Swatches
  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.data.settings.accentColor = btn.dataset.accent;
      applyAccentColor(btn.dataset.accent);
    });
  });

  // Steam Trailer Auto-Fetch in Modal
  document.getElementById('btnFetchTrailer').addEventListener('click', async () => {
    const name = els.inputName.value.trim();
    const target = els.inputTarget.value.trim();
    if (!name && !target) {
      showToast('Önce oyun adını yaz.');
      return;
    }
    showToast('Steam fragmanı aranıyor...');
    const res = await window.kinetix.fetchSteamTrailer({ name, target });
    if (res && res.videoUrl) {
      els.inputVideo.value = res.videoUrl;
      showToast(`Fragman bulundu: ${res.title}`);
    } else {
      showToast('Bu öğe için otomatik fragman bulunamadı.');
    }
  });

  // Uninstall Application from PC
  document.getElementById('btnUninstallItem').addEventListener('click', async () => {
    const id = els.editItemId.value;
    const item = state.data.items.find((x) => x.id === id);
    if (!item) return;
    if (!confirm(`"${item.name}" uygulamasını bilgisayardan kaldırmak istiyor musun?`)) return;
    showToast(`${item.name} kaldırıcı başlatılıyor...`);
    const res = await window.kinetix.uninstallApp(item);
    if (res?.ok) {
      if (res.mode === 'uwp') {
        state.data.items = state.data.items.filter((x) => x.id !== id);
        await persist();
        closeItemModal();
        renderAll();
        showToast(`${item.name} bilgisayardan kaldırıldı.`);
      } else {
        showToast('Resmi kaldırıcı açıldı.');
      }
    } else {
      showToast('Kaldırma başlatılamadı.');
    }
  });

  document.getElementById('btnRefreshPing').addEventListener('click', () => {
    showToast('Ping değerleri ölçülüyor...');
    refreshPings();
  });

  document.getElementById('btnRefreshProcs').addEventListener('click', refreshHeavyProcesses);

  document.getElementById('btnFlushDns').addEventListener('click', async () => {
    const res = await window.kinetix.flushDns();
    showToast(res?.ok ? 'DNS önbelleği temizlendi.' : 'DNS temizlenemedi.');
    refreshPings();
  });

  document.getElementById('btnCleanTemp').addEventListener('click', async () => {
    const res = await window.kinetix.cleanTemp();
    showToast(`Temp temizlendi: ${res.deletedFiles} dosya (${res.freedMb} MB) boşaltıldı.`);
  });

  document.getElementById('btnTrimRam').addEventListener('click', async () => {
    showToast('RAM optimize ediliyor...');
    const res = await window.kinetix.trimMemory();
    showToast(`RAM optimize edildi (~${res.freedRamMb} MB serbest bırakıldı).`);
    refreshMetrics();
  });

  document.getElementById('btnGameModeBoost').addEventListener('click', async () => {
    showToast('Oyun Modu aktifleştiriliyor...');
    const res = await window.kinetix.activateGameMode();
    if (res?.ok) {
      showToast(`Oyun Modu Aktif · ${res.powerPlan} · ${res.freedRamMb} MB RAM & ${res.freedTempMb} MB Temp temizlendi.`);
      refreshMetrics();
      refreshDevicesAndPower();
      refreshPings();
    }
  });

  document.querySelectorAll('[data-dns]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.dns;
      showToast('DNS güncelleniyor (Windows izni gerekebilir)...');
      await window.kinetix.setGamingDns(provider);
      showToast(`DNS güncellendi: ${btn.textContent}`);
      setTimeout(refreshPings, 800);
    });
  });

  let volumeTimer = null;
  els.sysVolumeSlider.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    els.volumeLabel.textContent = `${val}%`;
    clearTimeout(volumeTimer);
    volumeTimer = setTimeout(async () => {
      const res = await window.kinetix.setAudioState({ volume: val, muted: false });
      if (res?.ok) renderAudioUI(res.volume, res.muted);
    }, 120);
  });

  els.btnSysMute.addEventListener('click', async () => {
    const nextMuted = !systemState.audio.muted;
    const res = await window.kinetix.setAudioState({ muted: nextMuted });
    if (res?.ok) {
      renderAudioUI(res.volume, res.muted);
      showToast(res.muted ? 'Sistem sesi kapatıldı.' : 'Sistem sesi açıldı.');
    }
  });

  document.querySelectorAll('[data-sys-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.sysAction;
      const res = await window.kinetix.runSystemAction(action);
      if (res?.ok) {
        if (action === 'taskmgr') showToast('Görev Yöneticisi açıldı.');
        if (action === 'sound') showToast('Ses ayarları açıldı.');
      }
    });
  });

  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderGrid();
  });

  els.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderGrid();
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.data.settings.cardSize = btn.dataset.size;
      await persist();
      renderGrid();
    });
  });

  els.btnHeroLaunch.addEventListener('click', () => {
    const item = state.data.items.find((x) => x.id === state.selectedId);
    if (item) launchItem(item);
  });

  els.btnHeroEdit.addEventListener('click', () => {
    const item = state.data.items.find((x) => x.id === state.selectedId);
    if (item) openItemModal(item);
  });

  els.btnHeroFavorite.addEventListener('click', () => {
    const item = state.data.items.find((x) => x.id === state.selectedId);
    if (item) toggleFavorite(item);
  });

  els.btnToggleMute.addEventListener('click', async () => {
    state.data.settings.muted = !state.data.settings.muted;
    els.heroVideo.muted = state.data.settings.muted;
    await persist();
    showToast(state.data.settings.muted ? 'Video sesi kapatıldı.' : 'Video sesi açıldı.');
  });

  document.getElementById('btnPickApp').addEventListener('click', async () => {
    const picked = await window.kinetix.pickAppFile();
    if (!picked) return;
    els.inputTarget.value = picked.filePath;
    if (!els.inputName.value) els.inputName.value = picked.name;
    state.tempIconDataUrl = picked.iconDataUrl || '';
  });

  document.getElementById('btnPickVideo').addEventListener('click', async () => {
    const file = await window.kinetix.pickMediaFile('video');
    if (file) els.inputVideo.value = file;
  });

  document.getElementById('btnPickCover').addEventListener('click', async () => {
    const file = await window.kinetix.pickMediaFile('image');
    if (file) els.inputCover.value = file;
  });

  document.getElementById('btnSearchWebCover').addEventListener('click', async () => {
    const name = els.inputName.value.trim();
    if (!name) {
      showToast('Önce uygulama veya oyun adını yaz.');
      return;
    }
    const sugBox = document.getElementById('coverSuggestions');
    sugBox.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">İnternetten görseller aranıyor...</div>`;
    sugBox.classList.remove('hidden');

    const urls = await window.kinetix.searchCoverCandidates(name, els.inputCategory.value);
    if (!urls || !urls.length) {
      sugBox.innerHTML = `<div class="sys-skeleton" style="grid-column:1/-1">Uygun görsel bulunamadı.</div>`;
      return;
    }

    sugBox.innerHTML = '';
    urls.slice(0, 6).forEach((url) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cover-thumb-btn';
      btn.title = 'Bu kapağı seç';
      btn.innerHTML = `<img src="${url}" alt="" loading="lazy" />`;
      btn.addEventListener('click', () => {
        els.inputCover.value = url;
        showToast('Kapak görseli seçildi.');
      });
      sugBox.appendChild(btn);
    });
  });

  document.getElementById('btnPickHeroVideo').addEventListener('click', async () => {
    const file = await window.kinetix.pickMediaFile('video');
    if (file) els.inputHeroVideo.value = file;
  });

  document.getElementById('btnClearHeroVideo').addEventListener('click', () => {
    els.inputHeroVideo.value = '';
  });

  document.getElementById('btnSaveSettings').addEventListener('click', async () => {
    state.data.settings.heroVideoPath = els.inputHeroVideo.value.trim();
    state.data.settings.autoPlayHoverVideo = els.chkHoverVideo.checked;
    state.data.settings.minimizeOnLaunch = els.chkMinimizeOnLaunch.checked;
    state.data.settings.autoGameModeOnLaunch = document.getElementById('chkAutoGameMode').checked;
    state.data.settings.minimizeToTray = document.getElementById('chkMinimizeToTray').checked;
    state.data.settings.openAtLogin = document.getElementById('chkOpenAtLogin').checked;
    state.data.settings.geminiApiKey = document.getElementById('inputGeminiKey').value.trim();
    await window.kinetix.setAutoStart(state.data.settings.openAtLogin);
    await persist();
    closeSettingsModal();
    renderAll();
    showToast('Ayarlar kaydedildi.');
  });

  els.btnDeleteItem.addEventListener('click', async () => {
    const id = els.editItemId.value;
    if (!id) return;
    state.data.items = state.data.items.filter((x) => x.id !== id);
    if (state.selectedId === id) state.selectedId = null;
    await persist();
    closeItemModal();
    renderAll();
    showToast('Öğe kütüphaneden kaldırıldı.');
  });

  els.itemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = els.editItemId.value;
    const target = els.inputTarget.value.trim();
    const name = els.inputName.value.trim();
    const category = els.inputCategory.value;
    const videoPath = els.inputVideo.value.trim();
    const coverUrl = els.inputCover.value.trim();

    if (!target || !name) return;

    let iconDataUrl = state.tempIconDataUrl;
    if (!iconDataUrl && !/^https?:|^steam:/i.test(target)) {
      iconDataUrl = await window.kinetix.getFileIcon(target);
    }

    if (id) {
      const existing = state.data.items.find((x) => x.id === id);
      if (existing) {
        existing.target = target;
        existing.name = name;
        existing.category = category;
        existing.videoPath = videoPath;
        existing.coverUrl = coverUrl;
        if (iconDataUrl) existing.iconDataUrl = iconDataUrl;
      }
      showToast(`${name} güncellendi.`);
    } else {
      const newItem = {
        id: `custom-${Date.now()}`,
        name,
        category,
        type: /^steam:/i.test(target) ? 'steam' : /^https?:/i.test(target) ? 'web' : 'exe',
        target,
        coverUrl,
        fallbackCoverUrl: '',
        heroUrl: coverUrl,
        videoPath,
        iconDataUrl,
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        tags: ['Özel']
      };
      state.data.items.unshift(newItem);
      state.selectedId = newItem.id;
      showToast(`${name} eklendi.`);
    }

    await persist();
    closeItemModal();
    renderAll();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && document.activeElement.tagName !== 'INPUT')) {
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
    } else if (e.key === 'Escape') {
      if (!els.itemModalBackdrop.classList.contains('hidden')) closeItemModal();
      else if (!els.settingsModalBackdrop.classList.contains('hidden')) closeSettingsModal();
      else if (!els.systemDrawerBackdrop.classList.contains('hidden')) closeSystemDrawer();
      else if (state.searchQuery) {
        state.searchQuery = '';
        els.searchInput.value = '';
        renderGrid();
      }
    } else if (e.key === 'Enter' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'BUTTON') {
      if (
        els.itemModalBackdrop.classList.contains('hidden') &&
        els.settingsModalBackdrop.classList.contains('hidden') &&
        els.systemDrawerBackdrop.classList.contains('hidden') &&
        state.selectedId
      ) {
        const item = state.data.items.find((x) => x.id === state.selectedId);
        if (item) launchItem(item);
      }
    }
  });
}

async function boot() {
  initAmbientCanvas();
  bindEvents();

  state.data = await window.kinetix.getLibrary();
  applyAccentColor(state.data.settings.accentColor || '#2563EB');

  window.kinetix.onLibraryUpdated((updated) => {
    state.data = updated;
    renderAll();
  });

  const savedSize = state.data.settings.cardSize || 'medium';
  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.size === savedSize);
  });

  renderAll();
  startSystemPolling();

  if (state.data.items.length === 0 || (state.data.settings.scanVersion || 0) < 2) {
    const [steamGames, winApps] = await Promise.all([
      window.kinetix.scanSteam(),
      window.kinetix.scanApps()
    ]);
    const combined = [...steamGames, ...winApps];
    state.data.settings.fullRegistryScanned = true;
    state.data.settings.scanVersion = 2;
    await persist();
    if (combined.length > 0) {
      await mergeScannedItems(combined, 'Tam PC Taraması');
    }
  }

  // Automatically fill in missing cover artwork in the background
  setTimeout(() => fetchMissingCovers(true), 1200);
}

boot();
