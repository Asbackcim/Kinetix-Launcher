const fs = require('fs');
const path = require('path');

class LibraryStorage {
  constructor(userDataPath) {
    this.filePath = path.join(userDataPath, 'kinetix-library.json');
    this.data = this.load();
  }

  getDefaultData() {
    return {
      settings: {
        heroVideoPath: '',
        muted: true,
        autoPlayHoverVideo: true,
        cardSize: 'medium',
        accentColor: '#2563EB',
        minimizeOnLaunch: false,
        minimizeToTray: false,
        autoGameModeOnLaunch: false,
        openAtLogin: false,
        clipsFolders: []
      },
      categories: ['Tümü', 'Oyunlar', 'Uygulamalar', 'Geliştirme', 'Araçlar', 'Favoriler'],
      items: []
    };
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          ...this.getDefaultData(),
          ...parsed,
          settings: {
            ...this.getDefaultData().settings,
            ...(parsed.settings || {})
          }
        };
      }
    } catch (err) {
      console.error('Failed to load library:', err);
    }
    return this.getDefaultData();
  }

  save(newData) {
    if (newData) {
      this.data = newData;
    }
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
      return true;
    } catch (err) {
      console.error('Failed to save library:', err);
      return false;
    }
  }

  getData() {
    return this.data;
  }
}

module.exports = LibraryStorage;
