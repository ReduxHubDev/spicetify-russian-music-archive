// NAME: RMA Uncensored
// AUTHOR: Russian Music Archive
// DESCRIPTION: Играет песни из russianmusicarchive.xyz вместо порезанных в Spotify
// Описание и обновления: https://github.com/ReduxHubDev/spicetify-russian-music-archive
(async function rmaUncensored() {
  // Поставили и командой, и через Marketplace: работает одна копия.
  if (window.rmaUncensored) return;
  // Файл на диске сам не обновляется: берём свежий с GitHub, как это делает Marketplace. Не вышло — работает этот.
  if (document.currentScript?.src.startsWith(`${location.origin}/extensions/`)) {
    const fresh = document.createElement('script');
    fresh.src = `https://cdn.jsdelivr.net/gh/ReduxHubDev/spicetify-russian-music-archive@main/rma-uncensored.js?time=${Date.now()}`;
    await new Promise((done) => {
      fresh.onload = fresh.onerror = done;
      setTimeout(done, 5000);
      document.body.append(fresh);
    });
    if (window.rmaUncensored) return;
  }
  window.rmaUncensored = true;
  while (!(window.Spicetify?.Player?.origin && Spicetify.Platform?.PlaybackAPI && Spicetify.Playbar?.Button && Spicetify.LocalStorage && Spicetify.Menu?.Item && Spicetify.PopupModal)) {
    await new Promise((r) => setTimeout(r, 300));
  }
  const { Player, LocalStorage: store } = Spicetify;
  const vol = Spicetify.Platform.PlaybackAPI;
  // Прямой адрес и вход через Cloudflare: VPN не всегда доходит до первого, а в России рвётся второй. Берём тот, что работает.
  const SERVERS = { main: 'https://api.russianmusicarchive.xyz/v1', global: 'https://api-g.russianmusicarchive.xyz/v1' };
  const conf = {
    all: store.get('rma:all') !== '0',
    server: SERVERS[store.get('rma:server')] ? store.get('rma:server') : 'auto',
    db: Math.max(-6, Math.min(6, Number(store.get('rma:db')) || 0)),
  };
  const chosen = () => store.get('rma:api')?.split(',') || (conf.server === 'auto' ? Object.values(SERVERS) : [SERVERS[conf.server]]);
  let hosts = chosen();
  let route = null;
  const PROBE = 65536;
  // «Нормализация громкости» Spotify: цели для «Тихо», «Нормально», «Громко», LUFS.
  const TARGETS = [-19, -14, -11];
  const USUAL_LUFS = -10;
  const DRIFT_MS = 700;
  const START_MS = 10000;

  const audio = new Audio();
  audio.preload = 'auto';
  // В скрытом окне браузер не грузит звук, пока страница ни разу его не играла. Играем тишину, как только окно видно.
  const SILENCE = `data:audio/wav;base64,UklGRi0HAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQkHAACA${'gICA'.repeat(600)}`;
  function prime() {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', prime);
    new Audio(SILENCE).play().catch(() => {});
  }
  document.addEventListener('visibilitychange', prime);
  prime();
  let enabled = store.get('rma:on') !== '0';
  let run = 0;
  let active = false;
  let volume = 0;
  let level = 1;
  let stalled = 0;
  let tried = null;
  const cache = new Map();
  const RETRY_MS = 15000;
  const FRESH_MS = 600000;
  const broken = new Map();

  // Громкость. Пока играет архив, Spotify заглушён, а ползунок и клавиши управляют нашим звуком.
  const nativeSet = (v) => Object.getPrototypeOf(vol).setVolume.call(vol, v);
  const isLocal = () => vol._isLocal !== false;
  // Кривая Spotify, замер на четырёх уровнях: 50 дБ на всю шкалу.
  function loud() {
    audio.volume = volume > 0 ? Math.min(1, 10 ** (2.5 * (volume - 1) + conf.db / 20) * level) : 0;
  }
  function applyVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    loud();
    store.set('rma:volume', String(volume));
    vol._muteHelper?.onVolumeChange(volume);
    vol.emitVolume();
  }
  async function levelOf(lufs) {
    const q = Spicetify.Platform.SettingsAPI?.quality;
    const [on, target] = await Promise.all([q?.normalizeVolume?.getValue(), q?.volumeLevel?.getValue()]).catch(() => []);
    return on === false ? 1 : 10 ** (((TARGETS[target] ?? -14) - (lufs ?? USUAL_LUFS)) / 20);
  }
  function takeVolume() {
    const saved = store.get('rma:volume');
    const own = saved ? Number(saved) : vol._volume;
    Object.defineProperty(vol, '_volume', {
      configurable: true,
      get: () => volume,
      // Громкость подняли мимо нас (клавиша, телефон): берём её себе и снова глушим Spotify.
      set: (v) => { if (v > 0) setTimeout(() => { if (active && isLocal()) { applyVolume(v); nativeSet(0); } }, 300); },
    });
    vol.setVolume = async (v) => applyVolume(v);
    vol.raiseVolume = async () => applyVolume(volume + 0.1);
    vol.lowerVolume = async () => applyVolume(volume - 0.1);
    applyVolume(own);
    nativeSet(0);
  }
  function giveVolume() {
    for (const k of ['_volume', 'setVolume', 'raiseVolume', 'lowerVolume']) delete vol[k];
    if (isLocal()) vol._volume = volume;
    restoreVolume();
  }
  // На чужом устройстве громкость не трогаем: вернём, когда звук снова будет здесь.
  function restoreVolume() {
    const saved = store.get('rma:volume');
    if (saved === null || saved === undefined || active || !isLocal()) return;
    store.remove('rma:volume');
    if (Number(saved) > 0) nativeSet(Number(saved));
  }

  const button = new Spicetify.Playbar.Button('Русский музыкальный архив', '<svg viewBox="38 30 169 169" width="16" height="16" fill="currentColor"><path d="m122.74,32.6s1.57,1.27,3.43,2.7c11.32,8.86,21.48,17.79,27.25,23.94,7.69,8.21,12.39,14.72,16.28,22.61,1.74,3.51,2.57,5.55,3.73,9.07,4.46,13.75,5.92,25.34,4.5,35.77-.97,7.03-3.71,13.81-7.89,19.44-.53.72-1.01,1.31-1.05,1.31s-2.32-2.19-5.06-4.88c-11.71-11.49-28.39-27.87-32.75-32.17-4.23-4.19-27.39-26.92-31.33-30.79l-1.59-1.56,5.74-5.12c11.33-10.12,15.63-13.99,15.59-14.02-.01-.03-2.38-.67-5.23-1.45-2.85-.79-7.62-2.08-10.6-2.9s-7.62-2.08-10.31-2.81l-4.89-1.34-8.67,8.55c-11.74,11.57-27.16,26.92-27.16,27.02s18.69,19.04,18.84,19.11c.08.03,5.62-5.71,13.34-13.82,1.04-1.08,1.91-1.97,1.97-1.97.11,0,1.97,1.91,19.49,20.04,7.97,8.24,16.6,17.15,19.19,19.82,19.33,19.95,28.95,29.89,28.98,30.02.11.38-6.36,2.84-9.53,3.64-14.31,3.61-28.16,1.12-41.17-7.42-4.34-2.85-9.03-6.61-11.77-9.46-1.1-1.12-1.97-1.8-2.52-1.94-.3-.07-.51.13-1.63,1.43-.72.83-1.72,1.93-2.22,2.43l-.93.91-2.36.04-2.38.06-2.08,2.18-2.08,2.19-1.21-.1c-.66-.04-1.8-.13-2.54-.17l-1.36-.1-.38,1.24c-.46,1.53-1.59,3.75-2.69,5.29s-3.77,4.22-5.96,5.96c-.97.77-3.59,2.74-5.82,4.36-2.24,1.63-4.82,3.59-5.76,4.37-3.96,3.3-7.09,7.27-8.13,10.28-1.66,4.79.31,9.31,4.7,10.74.82.27,1.32.34,2.5.34,2.99-.01,4.78-1.03,8.72-4.98,2.47-2.47,2.99-3.12,7.59-9.22,4.71-6.26,6.28-8.2,8.35-10.28,1.97-1.95,3.8-3.42,5.3-4.2.96-.49,2.92-1.05,3.75-1.05.25,0,.49-.08.53-.2.07-.17-.44-4.37-.59-4.88-.04-.14.27-.48.87-.98.52-.42,1.12-.91,1.36-1.1l.41-.34,3.11,3.09c3.29,3.26,4.85,4.7,7.27,6.66,7.23,5.89,14.1,9.8,21.82,12.41,3.81,1.29,6.33,1.88,11.43,2.69.24.04,1.5.17,2.81.28,8.66.76,18.19-.69,26.64-4.04,3.11-1.24,6.71-3.09,9.21-4.75l1.04-.67,5.53,5.71c4.7,4.86,7.82,8.1,14.59,15.11l1.05,1.08,1.27-.35c7.06-2.04,10.32-5.13,12.46-11.87l.45-1.45-1.32-1.29c-1.43-1.39-16.82-16.48-18.92-18.56l-1.29-1.28.9-1.18c4.22-5.46,7.82-12.36,10.19-19.54,1.65-4.99,2.59-9.53,3.4-16.53.24-2.11.25-11.08,0-12.79-.1-.7-.25-1.72-.32-2.25-.76-5.22-2.94-11.82-6.03-18.28-6.83-14.27-18.94-28.39-33.95-39.58-9.91-7.38-21.01-13.43-32.55-17.72-.58-.21-1.18-.44-1.34-.49-.15-.07-.25-.08-.21-.04Z"/></svg>', toggle);
  function paint() {
    button.element.style.setProperty('color', active ? 'var(--spice-button, #1ed760)' : '', 'important');
    button.element.style.opacity = enabled ? '' : '0.45';
    const label = active ? 'Играет запись из архива. Нажмите, чтобы вернуть звук Spotify'
      : enabled ? 'Записи из архива: включено' : 'Записи из архива: выключено';
    button.element.title = 'Правая кнопка мыши: настройки';
    button.label = label;
    button.element.setAttribute('aria-label', label);
    button.element.setAttribute('aria-pressed', String(enabled));
  }
  function toggle() {
    enabled = !enabled;
    store.set('rma:on', enabled ? '1' : '0');
    if (enabled) start(); else stop();
    Spicetify.showNotification(enabled ? 'Записи из архива включены' : 'Играет обычный звук Spotify');
  }

  // Настройки: правый клик по кнопке или меню профиля.
  function change(key, value) {
    conf[key] = value;
    store.set(`rma:${key}`, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
    if (key === 'db') { if (active) loud(); return; }
    hosts = chosen();
    route = null;
    cache.clear();
    broken.clear();
    start();
  }
  function settings() {
    const box = document.createElement('div');
    box.className = 'rma-settings';
    box.innerHTML = `<style>
.rma-settings { display: grid; gap: 20px; color: var(--spice-text); font-size: 14px; line-height: 1.45; }
.rma-settings label { display: grid; grid-template-columns: 1fr auto; gap: 4px 24px; align-items: center; cursor: pointer; }
.rma-settings small { grid-column: 1; font-size: 13px; color: var(--spice-subtext); }
.rma-settings b { font-weight: 600; }
.rma-settings input, .rma-settings select { accent-color: var(--spice-button); grid-column: 2; grid-row: 1 / span 2; }
.rma-settings input[type=checkbox] { width: 20px; height: 20px; margin: 0; }
.rma-settings input[type=range] { width: 170px; }
.rma-settings select { width: 170px; min-height: 36px; padding: 0 10px; border: 1px solid var(--spice-button-disabled); border-radius: 6px; background: var(--spice-main-elevated, var(--spice-card)); color: var(--spice-text); font: inherit; }
.rma-settings :focus-visible { outline: 2px solid var(--spice-button); outline-offset: 2px; }
.rma-settings a { color: var(--spice-text); text-decoration: underline; }
</style>
<label><b>Подменять песни</b><small>То же делает левый клик по кнопке в плеере</small><input type="checkbox" data-k="on"></label>
<label><b>Какие песни</b><small>Все из архива или только проверенные на цензуру</small><select data-k="all"><option value="1">Все из архива</option><option value="0">Только без цензуры</option></select></label>
<label><b>Громкость архива</b><small><output></output></small><input type="range" data-k="db" min="-6" max="6" step="1"></label>
<label><b>Сервер</b><small>Глобальный идёт через Cloudflare, нужен за некоторыми VPN</small><select data-k="server"><option value="auto">Автоматически</option><option value="main">Основной</option><option value="global">Глобальный</option></select></label>
<a href="https://github.com/ReduxHubDev/spicetify-russian-music-archive">Гайд и обновления</a>`;
    const at = (k) => box.querySelector(`[data-k=${k}]`);
    const shown = () => { box.querySelector('output').textContent = conf.db ? `${conf.db > 0 ? '+' : '−'}${Math.abs(conf.db)} дБ` : 'Как в Spotify'; };
    at('on').checked = enabled;
    at('all').value = conf.all ? '1' : '0';
    at('db').value = conf.db;
    at('server').value = conf.server;
    shown();
    at('on').onchange = toggle;
    at('all').onchange = (e) => change('all', e.target.value === '1');
    at('db').oninput = (e) => { change('db', Number(e.target.value)); shown(); };
    at('server').onchange = (e) => change('server', e.target.value);
    Spicetify.PopupModal.display({ title: 'Русский музыкальный архив', content: box });
  }
  button.element.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); settings(); });
  new Spicetify.Menu.Item('Русский музыкальный архив', false, settings).register();

  function stop() {
    run++;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (active) {
      active = false;
      giveVolume();
    }
    paint();
  }

  const get = (h, q) => fetch(`${h}/match?${q}`, { signal: AbortSignal.timeout(5000), credentials: 'omit' })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((d) => d.track);
  // Спрашиваем оба адреса сразу, без таймеров: в скрытом окне они срабатывают раз в минуту.
  const ask = (q) => Promise.any(hosts.map((h) => get(h, q)));
  const probe = async (h, id) => {
    const r = await fetch(`${h}/tracks/${id}/audio`, { headers: { Range: `bytes=0-${PROBE - 1}` }, signal: AbortSignal.timeout(START_MS), credentials: 'omit', cache: 'no-store' });
    if (!r.ok || (await r.arrayBuffer()).byteLength < PROBE) throw new Error(`звук: HTTP ${r.status}`);
    return h;
  };
  // Адрес для звука: первый, кто отдал 64 КБ. Оборванный Cloudflare в России столько не отдаёт. Помним до сбоя.
  function routeFor(id) {
    if (hosts.length === 1) return hosts[0];
    const mine = route ||= Promise.any(hosts.map((h) => probe(h, id)));
    mine.catch(() => { if (route === mine) route = null; });
    return mine;
  }

  // Ответ помним 10 минут: архив пополняется, а Spotify не закрывают днями. Ошибку не помним.
  function find(item) {
    if (!/^spotify:track:/.test(item?.uri || '')) return Promise.resolve(null);
    if (!(Date.now() - cache.get(item.uri)?.at < FRESH_MS)) {
      const m = item.metadata || {};
      const artist = [m.artist_name, ...Object.keys(m).filter((k) => /^artist_name:\d+$/.test(k)).map((k) => m[k])].filter(Boolean).join(', ');
      const ms = Number(m.duration) || item.duration?.milliseconds || 0;
      const title = m.title || item.name || '';
      if (!artist || !title || !ms) return Promise.resolve(null);
      const q = new URLSearchParams({ artist: artist.slice(0, 300), title: title.slice(0, 300), duration: (ms / 1000).toFixed(1), ...(conf.all ? {} : { uncensored: '1' }) });
      cache.set(item.uri, { at: Date.now(), track: ask(q)
          .catch((e) => { cache.delete(item.uri); broken.set(item.uri, Date.now()); console.warn('[rma]', e.message); return null; }) });
    }
    return cache.get(item.uri).track;
  }

  const ready = () => new Promise((ok, no) => {
    const done = (fn, v) => { clearTimeout(timer); audio.removeEventListener('canplay', yes); audio.removeEventListener('error', bad); fn(v); };
    const yes = () => done(ok);
    const bad = () => done(no, new Error('audio'));
    const timer = setTimeout(() => done(no, new Error('timeout')), START_MS);
    audio.addEventListener('canplay', yes);
    audio.addEventListener('error', bad);
  });

  async function start() {
    stop();
    const mine = run;
    const item = Player.data?.item;
    if (!enabled || !item || !isLocal()) return;
    tried = item.uri;
    if (Date.now() - broken.get(item.uri) < RETRY_MS) return;
    broken.delete(item.uri);
    const track = await find(item);
    if (mine !== run || !track) return;
    try {
      const h = await routeFor(track.id);
      if (mine !== run) return;
      audio.src = `${h}/tracks/${track.id}/audio`;
      await ready();
      if (mine !== run || !isLocal()) return;
      level = await levelOf(track.loudness);
      if (mine !== run) return;
      audio.currentTime = Player.getProgress() / 1000;
      audio.volume = 0;
      if (Player.isPlaying()) await audio.play();
      if (mine !== run) return;
      if (!isLocal()) return stop();
      active = true;
      stalled = 0;
      takeVolume();
      paint();
    } catch (e) {
      if (mine === run) giveUp(e.message);
    }
  }
  function giveUp(why) {
    console.warn('[rma] звук Spotify:', why);
    broken.set(Player.data?.item?.uri, Date.now());
    route = null;
    stop();
  }

  function sync() {
    if (!isLocal()) {
      tried = null;
      if (active) stop();
      return;
    }
    // Смены песни не было, но играть начали здесь: первый запуск или звук вернулся с телефона.
    // Или сбой сети прошёл: пробуем ещё раз.
    const uri = Player.data?.item?.uri;
    if (enabled && !active && Player.isPlaying() && (tried !== uri || Date.now() - broken.get(uri) >= RETRY_MS)) start();
    if (!active) return;
    const at = Player.getProgress() / 1000;
    if (!Player.isPlaying() || at >= audio.duration) { if (!audio.paused) audio.pause(); return; }
    if (audio.seeking || audio.readyState < 3) {
      stalled ||= Date.now();
      if (Date.now() - stalled > START_MS) giveUp('stalled');
      return;
    }
    stalled = 0;
    if (Math.abs(audio.currentTime - at) * 1000 > DRIFT_MS) audio.currentTime = at;
    if (audio.paused) audio.play().catch((e) => { if (e.name !== 'AbortError') giveUp(e.message); });
  }

  audio.addEventListener('error', () => { if (active) giveUp('audio'); });
  Player.addEventListener('songchange', () => {
    start();
    // Следующую песню спрашиваем заранее, чтобы подмена началась сразу.
    if (enabled) setTimeout(() => find(Spicetify.Queue?.nextTracks?.[0]?.contextTrack), 3000);
  });
  Player.addEventListener('onplaypause', sync);
  setInterval(sync, 250);
  vol.getEvents().addListener('volume', restoreVolume);
  // Команда может не дойти: сохранённую громкость не стираем, её вернёт следующий запуск.
  window.addEventListener('beforeunload', () => { if (active && isLocal()) nativeSet(volume); });
  restoreVolume();
  start();
})();
