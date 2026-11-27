const systemMonitor = require('./systemMonitor');
const optimizer = require('./optimizer');

async function callGemini(apiKey, userPrompt, contextSummary) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Sen Kinetix (AsbackDEV) masaüstü oyun & sistem başlatıcısının akıllı Türkçe yapay zeka asistanısın. Kısa, net ve faydalı cevap ver.\nKullanıcı PC Bilgisi:\n${contextSummary}\n\nKullanıcı Mesajı: ${userPrompt}`
          }
        ]
      }
    ]
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch {
    return null;
  }
}

async function handleAiMessage(message, libraryData) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  const items = libraryData?.items || [];

  // 1. Launch app/game intent ("... aç", "... başlat", "... gir")
  if (/(aç|başlat|baslat|gir|çalıştır|calistir)$/i.test(lower)) {
    const query = lower
      .replace(/(uygulamasını|oyununu|oyunu|uygulamayı|'ı|'i|'u|'ü|'yi|'yı|'yu|'yü)/gi, '')
      .replace(/(aç|başlat|baslat|gir|çalıştır|calistir)$/gi, '')
      .trim();

    if (query.length >= 2) {
      const hit = items.find((i) => i.name.toLowerCase().includes(query));
      if (hit) {
        return {
          reply: `**${hit.name}** başlatılıyor... İyi eğlenceler!`,
          action: { type: 'launch', itemId: hit.id }
        };
      }
    }
  }

  // 2. Close heavy app intent ("chrome kapat", "discord kapat")
  if (/(kapat|sonlandır|öldür)/i.test(lower)) {
    const procs = await optimizer.getHeavyProcesses();
    const targetProc = procs.find((p) => lower.includes(p.name.toLowerCase()));
    if (targetProc) {
      const res = await optimizer.killProcessByName(targetProc.name);
      return {
        reply: res.ok
          ? `**${targetProc.name}** kapatıldı ve **${targetProc.ramMb} MB** RAM serbest bırakıldı.`
          : `**${targetProc.name}** kapatılamadı.`
      };
    }
  }

  // 3. Game Mode / Boost / Speed up
  if (/(oyun modu|boost|hızlandır|hizlandir|fps artır|fps artir|optimize)/i.test(lower)) {
    const res = await optimizer.activateGameMode();
    return {
      reply: `Oyun Modu aktifleştirildi!\n• Güç Planı: **${res.powerPlan}**\n• DNS önbelleği temizlendi\n• **${res.freedRamMb} MB** RAM ve **${res.freedTempMb} MB** geçici dosya temizlendi.`
    };
  }

  // 4. Leftover game files / Storage clean
  if (/(eski oyun|kalıntı|kalinti|depolama|yer aç|yer ac|önbellek|onbellek|temizle|sil)/i.test(lower)) {
    if (/(sil|temizle|boşalt|bosalt)/i.test(lower)) {
      const res = await optimizer.optimizeStorage({
        temp: true,
        shader: true,
        crash: true,
        gameCache: true,
        orphans: true,
        recycle: true
      });
      return {
        reply: `Eski oyun önbellekleri (FiveM, VALORANT, Riot, Epic, Steam), shader cache ve geçici dosyalar temizlendi! Toplam **${res.freedMb} MB** (${res.deletedFiles} dosya) + Geri Dönüşüm Kutusu boşaltıldı.`
      };
    }
    const st = await optimizer.analyzeStorage();
    return {
      reply: `Depolama Analizi:\n• Eski Oyun Önbellekleri (FiveM/Riot/Epic/Steam): **${st.gameCacheMb} MB**\n• Kalıntı Oyun Klasörleri: **${st.orphanMb} MB** (${st.orphanGames.length} klasör)\n• GPU Shader Cache: **${st.shaderMb} MB**\n• Windows Temp: **${st.tempMb} MB**\nToplam **${st.totalMb} MB** temizlenebilir. "Eski oyun dosyalarını temizle" yazarsan hemen silebilirim.`
    };
  }

  // 5. Ping check
  if (/(ping|gecikme|internet|ağ|lag)/i.test(lower)) {
    const pings = await optimizer.measurePings();
    const lines = pings.map((p) => `• ${p.label}: **${p.ok ? `${p.ms} ms` : 'Zaman aşımı'}**`).join('\n');
    return {
      reply: `Canlı Ping Sonuçların:\n${lines}\n\nPing düşürmek istersen "Oyun modunu aç" yazabilir veya Sistem Paneli → Ping & Boost sekmesinden 1.1.1.1 Cloudflare DNS'e geçebilirsin.`
    };
  }

  // 6. Battery & Devices
  if (/(şarj|sarj|pil|fare|mouse|kulaklık|kulaklik|cihaz)/i.test(lower)) {
    const dev = await systemMonitor.getDevicesAndBatteries();
    const lines = [];
    for (const d of dev.devices || []) {
      lines.push(`• **${d.name}**: %${d.battery}`);
    }
    if (dev.laptop) {
      lines.push(`• **${dev.laptop.name}**: %${dev.laptop.percent} (${dev.laptop.charging ? 'Şarj Oluyor' : 'Pilde'})`);
    }
    return {
      reply: lines.length
        ? `Bağlı Cihazların Pil Durumu:\n${lines.join('\n')}`
        : 'Şu an pil bilgisi paylaşan kablosuz cihaz algılanmadı.'
    };
  }

  // 7. System status / GPU / CPU / RAM
  if (/(sistem|sıcaklık|sicaklik|gpu|cpu|ram|performans|durum)/i.test(lower)) {
    const fast = systemMonitor.getFastMetrics();
    const gpu = await systemMonitor.getGpuStats();
    const gpuLine = gpu
      ? `• GPU (${gpu.name.replace(/^NVIDIA GeForce\s+/i, '')}): **%${gpu.utilization}** · **${gpu.temperature}°C**`
      : '';
    return {
      reply: `Canlı Sistem Durumu:\n• CPU: **%${fast.cpuPercent}** (${fast.cpuCores} çekirdek)\n• RAM: **%${fast.ramPercent}** (${fast.ramUsedGb} / ${fast.ramTotalGb} GB)\n${gpuLine}`
    };
  }

  // 8. Game recommendation from user's own library
  if (/(ne oynasam|oyun öner|oyun oner|tavsiye|sıkıldım|sikildim)/i.test(lower)) {
    const games = items.filter((i) => i.category === 'Oyunlar');
    if (!games.length) {
      return { reply: 'Henüz kütüphanende taranmış oyun görünmüyor. Sol menüden **Oyunlar** butonuna basarak tarayabilirsin.' };
    }
    const picks = [...games].sort(() => Math.random() - 0.5).slice(0, 3);
    const listStr = picks.map((g, idx) => `${idx + 1}. **${g.name}**`).join('\n');
    return {
      reply: `Kütüphanenden senin için seçtiğim 3 oyun:\n${listStr}\n\nHerhangi birini açmam için örneğin **"${picks[0].name} aç"** yazman yeterli!`,
      action: { type: 'highlight', itemId: picks[0].id }
    };
  }

  // 9. Optional Gemini API for open-ended AI chat
  const apiKey = (libraryData?.settings?.geminiApiKey || '').trim();
  if (apiKey) {
    const fast = systemMonitor.getFastMetrics();
    const gpu = await systemMonitor.getGpuStats();
    const gameNames = items.filter((i) => i.category === 'Oyunlar').slice(0, 20).map((g) => g.name).join(', ');
    const ctx = `CPU: ${fast.cpuModel}, RAM: ${fast.ramTotalGb}GB, GPU: ${gpu ? gpu.name : 'Bilinmiyor'}, Kurulu Oyunlar: ${gameNames}`;
    const aiText = await callGemini(apiKey, text, ctx);
    if (aiText) {
      return { reply: aiText };
    }
  }

  return {
    reply: `Bunu senin için hemen yapabilirim:\n• **"FiveM aç"** veya **"Valorant başlat"** (oyun/uygulama açma)\n• **"Oyun modunu aç"** (Güç planı + RAM + DNS boost)\n• **"Eski oyun dosyalarını temizle"** (FiveM/Riot/Steam cache temizliği)\n• **"Ping ölç"** · **"Şarjım kaç?"** · **"Sistem durumu"** · **"Ne oynasam?"**\n\n*(Daha derin genel sohbet ve oyun ayar tavsiyeleri için Ayarlar'dan ücretsiz Gemini API anahtarı da ekleyebilirsin.)*`
  };
}

module.exports = {
  handleAiMessage
};
