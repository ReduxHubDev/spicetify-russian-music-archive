// NAME: RMA Uncensored
// AUTHOR: Russian Music Archive
// DESCRIPTION: Играет песни из russianmusicarchive.xyz вместо порезанных в Spotify
// Описание и обновления: https://github.com/ReduxHubDev/spicetify-russian-music-archive
(async function rmaUncensored() {
  // Поставили и командой, и через Marketplace: работает одна копия.
  if (window.rmaUncensored) return;
  window.rmaUncensored = true;
  while (!(window.Spicetify?.Player?.origin && Spicetify.Platform?.PlaybackAPI && Spicetify.Playbar?.Button && Spicetify.LocalStorage && Spicetify.Menu?.Item && Spicetify.PopupModal)) {
    await new Promise((r) => setTimeout(r, 300));
  }
  const { Player, LocalStorage: store } = Spicetify;
  const vol = Spicetify.Platform.PlaybackAPI;
  // Прямой адрес и вход через Cloudflare: VPN не всегда доходит до первого, а в России рвётся второй. Первым идёт ответивший.
  const SERVERS = { main: 'https://api.russianmusicarchive.xyz/v1', global: 'https://api-g.russianmusicarchive.xyz/v1' };
  const conf = {
    all: store.get('rma:all') !== '0',
    badge: store.get('rma:badge') !== '0',
    server: SERVERS[store.get('rma:server')] ? store.get('rma:server') : 'auto',
    db: Math.max(-6, Math.min(6, Number(store.get('rma:db')) || 0)),
  };
  const chosen = () => store.get('rma:api')?.split(',') || (conf.server === 'auto' ? Object.values(SERVERS) : [SERVERS[conf.server]]);
  let hosts = chosen();
  const prefer = (h) => { hosts = [h, ...hosts.filter((x) => x !== h)]; };
  const SECOND_MS = 1500;
  // «Нормализация громкости» Spotify: цели для «Тихо», «Нормально», «Громко», LUFS.
  const TARGETS = [-19, -14, -11];
  const USUAL_LUFS = -10;
  const DRIFT_MS = 700;
  const START_MS = 10000;

  const audio = new Audio();
  audio.preload = 'auto';
  let enabled = store.get('rma:on') !== '0';
  let run = 0;
  let active = false;
  let volume = 0;
  let level = 1;
  let stalled = 0;
  let tried = null;
  const cache = new Map();
  const RETRY_MS = 60000;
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

  const button = new Spicetify.Playbar.Button('Русский музыкальный архив', '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M1 2.5h14v3H1zm1 4h12V14H2zm3.5 2v1.5h5V8.5z"/></svg>', toggle);
  const badge = document.createElement('span');
  badge.textContent = 'Из архива';
  badge.style.cssText = 'margin-inline-start:6px;font-size:12px;line-height:1;font-weight:600;white-space:nowrap';
  button.element.style.cssText += ';width:auto!important;min-width:32px!important;max-width:none!important;aspect-ratio:auto!important;padding-inline:8px!important;flex-shrink:0;display:inline-flex!important;align-items:center;justify-content:center';
  button.element.append(badge);
  function paint() {
    button.active = active;
    badge.style.display = active && conf.badge ? '' : 'none';
    button.element.style.color = active ? 'var(--spice-button-active, #1ed760)' : '';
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
    if (key === 'badge') return paint();
    hosts = chosen();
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
<label><b>Надпись «Из архива»</b><small>Показывать рядом с кнопкой, когда играет запись архива</small><input type="checkbox" data-k="badge"></label>
<a href="https://github.com/ReduxHubDev/spicetify-russian-music-archive">Гайд и обновления</a>`;
    const at = (k) => box.querySelector(`[data-k=${k}]`);
    const shown = () => { box.querySelector('output').textContent = conf.db ? `${conf.db > 0 ? '+' : '−'}${Math.abs(conf.db)} дБ` : 'Как в Spotify'; };
    at('on').checked = enabled;
    at('all').value = conf.all ? '1' : '0';
    at('db').value = conf.db;
    at('server').value = conf.server;
    at('badge').checked = conf.badge;
    shown();
    at('on').onchange = toggle;
    at('all').onchange = (e) => change('all', e.target.value === '1');
    at('db').oninput = (e) => { change('db', Number(e.target.value)); shown(); };
    at('server').onchange = (e) => change('server', e.target.value);
    at('badge').onchange = (e) => change('badge', e.target.checked);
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
    .then((d) => ({ h, track: d.track }));
  async function ask(q) {
    const [one, two] = hosts;
    const first = get(one, q);
    if (!two) return (await first).track;
    let got = false;
    const second = Promise.race([first.then(() => { got = true; }), new Promise((r) => setTimeout(r, SECOND_MS))])
      .catch(() => {}).then(() => (got ? first : get(two, q)));
    const { h, track } = await Promise.any([first, second]);
    prefer(h);
    return track;
  }

  // Ответ «нет» помним до перезапуска, ошибку — нет.
  function find(item) {
    if (!/^spotify:track:/.test(item?.uri || '')) return Promise.resolve(null);
    if (!cache.has(item.uri)) {
      const m = item.metadata || {};
      const artist = [m.artist_name, ...Object.keys(m).filter((k) => /^artist_name:\d+$/.test(k)).map((k) => m[k])].filter(Boolean).join(', ');
      const ms = Number(m.duration) || item.duration?.milliseconds || 0;
      const title = m.title || item.name || '';
      if (!artist || !title || !ms) return Promise.resolve(null);
      const q = new URLSearchParams({ artist: artist.slice(0, 300), title: title.slice(0, 300), duration: (ms / 1000).toFixed(1), ...(conf.all ? {} : { uncensored: '1' }) });
      cache.set(item.uri, ask(q)
          .catch((e) => { cache.delete(item.uri); console.warn('[rma]', e.message); return null; }));
    }
    return cache.get(item.uri);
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
    const track = await find(item);
    if (mine !== run || !track) return;
    try {
      for (const h of [...hosts]) {
        audio.src = `${h}/tracks/${track.id}/audio`;
        const ok = await ready().then(() => true, () => false);
        if (mine !== run || !isLocal()) return;
        if (ok) { prefer(h); break; }
        if (h === hosts.at(-1)) throw new Error('audio');
      }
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
    prefer(hosts.at(-1));
    stop();
  }

  function sync() {
    if (!isLocal()) {
      tried = null;
      if (active) stop();
      return;
    }
    // Смены песни не было, но играть начали здесь: первый запуск или звук вернулся с телефона.
    if (enabled && tried !== Player.data?.item?.uri && Player.isPlaying()) start();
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
