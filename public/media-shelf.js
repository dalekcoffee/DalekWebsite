(function () {
  'use strict';

  var LB_USER    = 'Dalek.coffee';
  /* Simkl addresses profiles by numeric account id, not by username -
     simkl.com/dalekcoffee/ does not resolve to the profile. Find yours in the
     URL of your own dashboard. */
  var SIMKL_USER_ID = '8848544';
  var SIMKL_PROFILE_URL = 'https://simkl.com/' + SIMKL_USER_ID + '/dashboard/';

  /*
   * ─── n8n webhook URLs ───────────────────────────────────────────────────────
   * Music (unchanged from production MusicEmbed):
   *   GET N8N_STATS_WEBHOOK + '?range=' + (now_playing | this_month | this_year | all_time)
   *
   * Media feed (the "Carrd Media Feed" workflow in n8n):
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=now'        → live session  (Plex webhook state)
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=watching'   → { entries: [...] }  (Simkl)
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=recent'     → { entries: [...] }  (Simkl)
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=favorites'  → { entries: [...] }  (Simkl)
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=toprated'   → { entries: [...] }  (Simkl)
   *   GET N8N_MEDIA_FEED_WEBHOOK + '?range=rated'      → { entries: [...] }  (the ratings below the Top Rated cut)
   *
   * Leave the feed URL empty to run music-only (video sections show empty states).
   */
  var N8N_NP_WEBHOOK    = 'https://n8n.bakalabs.dev/webhook/f84033fe-a000-47f5-986a-e5444ab230e6';
  var N8N_STATS_WEBHOOK = 'https://n8n.bakalabs.dev/webhook/f84033fe-a000-47f5-986a-e5444ab230e6';
  var N8N_MEDIA_FEED_WEBHOOK = 'https://n8n.bakalabs.dev/webhook/media-feed';

  /*
   * ─── Video half: Simkl + Plex ──────────────────────────────────────────────
   * Trakt limited free accounts to a single connected app, so the feed moved to
   * Simkl (free, no app limit, TV + film + anime as first-class) for history,
   * watching, ratings and favorites. The live "Now Watching" row does NOT come
   * from Simkl - Simkl only records a watch at the 90% mark, which is far too
   * late to be "live" - it comes straight from the Plex webhook state that n8n
   * already keeps. Set false to hide the whole video half (Now Watching, "On
   * Screen", "Ratings & Reviews", and the Simkl link in the header); music is
   * unaffected either way.
   */
  var VIDEO_ENABLED = true;

  /*
   * ─── Sandbox overrides (test harness only) ─────────────────────────────────
   *   ?mock=1&live=video|music|both|none&newer=video|music
   *   ?feed=<feed-url>&music=<url>&accent=<css color>
   * Read only on localhost, a file:// copy, or the hosted test.html. Anywhere
   * else - dalek.coffee included - the query string is ignored, so a crafted
   * link can't point the shelf at someone else's feed.
   */
  function isSandbox() {
    var loc = window.location;
    if (loc.protocol === 'file:') return true;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return true;
    return loc.hostname === 'dalekcoffee.github.io' && /\/MediaShelf\/test\.html$/.test(loc.pathname);
  }
  var QS = null;
  try { if (isSandbox()) QS = new URLSearchParams(window.location.search); } catch (e) {}
  function qp(k) { return QS ? QS.get(k) : null; }
  var MOCK = qp('mock') === '1';
  /* ?trakt= kept as an alias so old bookmarked sandbox URLs still work */
  if (qp('feed') || qp('trakt')) N8N_MEDIA_FEED_WEBHOOK = qp('feed') || qp('trakt');
  if (qp('music')) { N8N_NP_WEBHOOK = qp('music'); N8N_STATS_WEBHOOK = qp('music'); }
  var ICO_REST = 'f7ecdc';

  var MUSIC_BRANDS = [
    { label: 'YouTube',    icon: 'youtube',    url: 'https://www.youtube.com/results?search_query=' },
    { label: 'Spotify',    icon: 'spotify',    url: 'https://open.spotify.com/search/' },
    { label: 'SoundCloud', icon: 'soundcloud', url: 'https://soundcloud.com/search?q=' },
    { label: 'Genius',     icon: 'genius',     url: 'https://genius.com/search?q=' }
  ];

  /* ─── URL guard for values that come from a feed ─────────────────────────
   * Feed fields end up in a.href and img.src. Only web URLs pass - http is
   * upgraded to https (the page is https; browsers upgrade images the same
   * way), anything else (javascript:, data:, garbage) comes back as '' - and
   * when hosts are given, the URL must also sit on one of them or a subdomain. */
  function safeUrl(u, hosts) {
    if (!u) return '';
    var p;
    try { p = new URL(String(u)); } catch (e) { return ''; }
    if (p.protocol === 'http:') p.protocol = 'https:';
    if (p.protocol !== 'https:') return '';
    if (hosts) {
      var h = p.hostname.toLowerCase(), ok = false;
      for (var i = 0; i < hosts.length; i++) {
        if (h === hosts[i] || h.slice(-(hosts[i].length + 1)) === '.' + hosts[i]) { ok = true; break; }
      }
      if (!ok) return '';
    }
    return p.href;
  }

  function mediaBrandDefs(item) {
    var q = encodeURIComponent(item.title || '');
    var defs = [
      { label: 'YouTube', icon: 'youtube', href: 'https://www.youtube.com/results?search_query=' + q },
      { label: 'IMDb',    icon: 'imdb',    href: safeUrl(item.imdbUrl, ['imdb.com']) || ('https://www.imdb.com/find/?q=' + q) },
      { label: 'Simkl',   icon: 'simkl',   href: safeUrl(item.simklUrl, ['simkl.com']) || ('https://simkl.com/search/?q=' + q) }
    ];
    if (item.isAnime) defs.push({ label: 'Crunchyroll', icon: 'crunchyroll', href: 'https://www.crunchyroll.com/search?q=' + q });
    return defs;
  }

  function fillBtns(container, defs) {
    container.innerHTML = '';
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (!safeUrl(d.href)) continue;
      var a = document.createElement('a');
      a.className = 'dks-btn';
      a.dataset.platform = d.icon;
      a.href = d.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (d.icon) {
        var ico = document.createElement('img');
        ico.src = 'https://cdn.simpleicons.org/' + d.icon + '/' + ICO_REST;
        ico.alt = '';
        ico.setAttribute('aria-hidden', 'true');
        /* An unknown simpleicons slug 404s into a broken-image glyph; drop the
           icon instead so the chip degrades to a clean text-only button. */
        ico.onerror = function () { if (this.parentNode) this.parentNode.removeChild(this); };
        a.appendChild(ico);
      }
      a.appendChild(document.createTextNode(d.label));
      container.appendChild(a);
    }
  }

  function musicBtnDefs(track, artist) {
    var q = encodeURIComponent(track + ' ' + artist);
    return MUSIC_BRANDS.map(function (b) {
      return { label: b.label, icon: b.icon, href: b.url + q };
    });
  }

  /* ─── 2-letter tile code from a title ─── */
  function codeFor(title) {
    if (!title) return '··';
    var words = String(title).replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (!words.length) return String(title).slice(0, 2).toUpperCase();
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  /* ─── Ratings are shown on Simkl's own 1-10 scale ────────────────────────
   * The Trakt-era card halved the score into 5 star glyphs, so a 9 rendered
   * as 4½ stars and didn't match what Simkl shows. Displaying the raw score
   * keeps the two in agreement and reads unambiguously at tile size. */
  function scoreText(score10) {
    var s = Math.round(score10 * 10) / 10;
    return (s % 1 === 0) ? String(s) : s.toFixed(1);
  }

  /* ─── Timestamp tolerance: unix seconds, unix millis, or ISO string ─── */
  function toUnix(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v > 1e12 ? Math.floor(v / 1000) : v;
    var t = Date.parse(v);
    return isNaN(t) ? 0 : Math.floor(t / 1000);
  }

  /* ─── Feed field tolerance ───────────────────────────────────────────────
   * The n8n workflow lives outside this repo and its output shape has drifted
   * between camelCase and snake_case; normalize once at load so render code
   * reads a single shape. Unknown fields pass through untouched. */
  var FIELD_ALIASES = {
    epWatched:    ['ep_watched', 'watchedEpisodes', 'watched_episodes', 'completed'],
    epTotal:      ['ep_total', 'totalEpisodes', 'total_episodes', 'airedEpisodes', 'aired_episodes'],
    watchedAt:    ['watched_at'],
    updatedAt:    ['updated_at'],
    episodeTitle: ['episode_title'],
    noteDate:     ['note_date'],
    noteSpoiler:  ['note_spoiler', 'spoiler'],
    imdbUrl:      ['imdb_url'],
    /* trakt_url/simklUrl stay in the alias list so a feed still emitting the
       old field name keeps linking somewhere sensible during the migration. */
    simklUrl:     ['simkl_url', 'traktUrl', 'trakt_url'],
    isAnime:      ['is_anime']
  };
  function normalizeEntry(e) {
    if (!e || typeof e !== 'object') return e;
    for (var key in FIELD_ALIASES) {
      if (e[key] == null) {
        var names = FIELD_ALIASES[key];
        for (var i = 0; i < names.length; i++) {
          if (e[names[i]] != null) { e[key] = e[names[i]]; break; }
        }
      }
    }
    if (e.watchedAt != null) e.watchedAt = toUnix(e.watchedAt);
    if (e.updatedAt != null) e.updatedAt = toUnix(e.updatedAt);
    return e;
  }

  /* ─── Relative time (unix seconds) ─── */
  function relTime(unixSec) {
    if (!unixSec) return '';
    var s = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
    if (s < 3600)        return Math.max(1, Math.floor(s / 60)) + 'm ago';
    if (s < 86400)       return Math.floor(s / 3600) + 'h ago';
    if (s < 86400 * 7)   return Math.floor(s / 86400) + 'd ago';
    if (s < 86400 * 30)  return Math.floor(s / (86400 * 7)) + 'w ago';
    if (s < 86400 * 365) return Math.floor(s / (86400 * 30)) + 'mo ago';
    return Math.floor(s / (86400 * 365)) + 'y ago';
  }

  /* ═══ Music cover-art resolution (unchanged plumbing: CAA → Deezer → iTunes) ═══ */
  function cleanStr(s) {
    if (!s) return '';
    s = s.replace(/\s+(feat\.|ft\.|featuring)\s+.*/i, '');
    s = s.split('(')[0].split('[')[0];
    return s.replace(/\s+/g, ' ').trim();
  }
  function normTitle(s) {
    if (!s) return '';
    s = cleanStr(s).toLowerCase().replace(/&/g, ' and ');
    s = s.replace(/[^a-z0-9]+/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }
  function titlesMatch(a, b) {
    a = normTitle(a); b = normTitle(b);
    if (!a || !b) return false;
    return a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
  }
  function scoreCandidate(cArtist, cTrack, cAlbum, artist, track, album) {
    if (!titlesMatch(cArtist, artist)) return 0;
    var tOk = titlesMatch(cTrack, track);
    var albOk = album ? titlesMatch(cAlbum, album) : false;
    if (!tOk && !albOk) return 0;
    return 1 + (tOk ? 2 : 0) + (albOk ? 2 : 0);
  }
  function getCoverInfo(t) {
    var meta = t.track_metadata || t;
    /* Prefer a cover URL the n8n workflow already resolved server-side (fast,
       cached, validated) - falls back through the client-side chain on error. */
    var direct = safeUrl(t.cover_url || meta.cover_url);
    if (direct) return { type: 'direct', url: direct };
    var map = meta.mbid_mapping || {};
    var add = meta.additional_info || {};
    var caaId = map.caa_id || t.caa_id || null;
    var caaRel = map.caa_release_mbid || t.caa_release_mbid || null;
    if (caaId && caaRel) {
      return { type: 'direct', url: 'https://archive.org/download/mbid-' + caaRel + '/mbid-' + caaRel + '-' + caaId + '_thumb250.jpg' };
    }
    var mbid = map.release_mbid || add.release_mbid || t.release_mbid || null;
    if (mbid) return { type: 'caa', mbid: mbid, isGroup: false };
    var rgmbid = add.release_group_mbid || t.release_group_mbid || null;
    if (rgmbid) return { type: 'caa', mbid: rgmbid, isGroup: true };
    return null;
  }
  function fetchCaaUrl(mbid, isGroup) {
    var endpoint = 'https://coverartarchive.org/' + (isGroup ? 'release-group' : 'release') + '/' + mbid;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    return fetch(endpoint, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (timer) clearTimeout(timer); if (!r.ok) return null; return r.json(); })
      .then(function (data) {
        if (!data || !data.images || !data.images.length) return null;
        var img = null;
        for (var i = 0; i < data.images.length; i++) { if (data.images[i].front) { img = data.images[i]; break; } }
        if (!img) img = data.images[0];
        return (img.thumbnails && (img.thumbnails['250'] || img.thumbnails.small)) || img.image || null;
      })
      .catch(function () { if (timer) clearTimeout(timer); return null; });
  }
  var jsonpSeq = 0;
  function jsonp(url, timeoutMs) {
    return new Promise(function (resolve) {
      var cb = '__dksJsonp' + (jsonpSeq++);
      var script = document.createElement('script');
      var done = false;
      function finish(data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        resolve(data);
      }
      var timer = setTimeout(function () { finish(null); }, timeoutMs || 8000);
      window[cb] = function (data) { finish(data); };
      script.onerror = function () { finish(null); };
      script.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 'output=jsonp&callback=' + cb;
      (document.head || document.documentElement).appendChild(script);
    });
  }
  function fetchDeezerUrl(artist, track, album) {
    var url = 'https://api.deezer.com/search?q=' + encodeURIComponent(cleanStr(artist) + ' ' + cleanStr(track)) + '&limit=10';
    return jsonp(url, 8000).then(function (data) {
      if (!data || !data.data || !data.data.length) return null;
      var best = null, bestScore = 0;
      for (var i = 0; i < data.data.length; i++) {
        var r = data.data[i];
        var s = scoreCandidate(r.artist && r.artist.name, r.title, r.album && r.album.title, artist, track, album);
        if (s > bestScore) { bestScore = s; best = r; }
      }
      if (!best || !best.album) return null;
      var u = best.album.cover_medium || best.album.cover_big || best.album.cover || '';
      if (!u || u.indexOf('/cover//') !== -1) return null;
      return u;
    });
  }
  function fetchItunesUrl(artist, track, album) {
    var q = encodeURIComponent(cleanStr(artist) + ' ' + cleanStr(track));
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    return fetch('https://itunes.apple.com/search?term=' + q + '&entity=song&limit=10&media=music', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (timer) clearTimeout(timer); if (!r.ok) return null; return r.json(); })
      .then(function (data) {
        if (!data || !data.results || !data.results.length) return null;
        var best = null, bestScore = 0;
        for (var i = 0; i < data.results.length; i++) {
          var r = data.results[i];
          var s = scoreCandidate(r.artistName, r.trackName, r.collectionName, artist, track, album);
          if (s > bestScore) { bestScore = s; best = r; }
        }
        if (!best || !best.artworkUrl100) return null;
        return best.artworkUrl100.replace('100x100bb', '250x250bb');
      })
      .catch(function () { if (timer) clearTimeout(timer); return null; });
  }
  var artCache = {};
  function loadCoverArt(imgEl, artist, track, album, info) {
    var cacheKey = (artist + '||' + track).toLowerCase();
    function show(url) {
      artCache[cacheKey] = url;
      imgEl.onload = function () { imgEl.style.display = 'block'; };
      imgEl.onerror = function () {
        if (!imgEl.dataset.fallbackTried) {
          imgEl.dataset.fallbackTried = '1';
          fallbacks().then(done);
        } else { artCache[cacheKey] = 'none'; }
      };
      imgEl.src = url;
    }
    function done(url) { if (url) show(url); else artCache[cacheKey] = 'none'; }
    function fallbacks() {
      return fetchDeezerUrl(artist, track, album).then(function (url) {
        return url ? url : fetchItunesUrl(artist, track, album);
      });
    }
    if (artCache[cacheKey]) {
      if (artCache[cacheKey] !== 'none') show(artCache[cacheKey]);
      return;
    }
    if (!info) { fallbacks().then(done); return; }
    if (info.type === 'direct') { show(info.url); return; }
    fetchCaaUrl(info.mbid, info.isGroup).then(function (url) {
      if (url) { show(url); return; }
      if (!info.isGroup) {
        fetchCaaUrl(info.mbid, true).then(function (url2) {
          if (url2) { show(url2); return; }
          fallbacks().then(done);
        });
      } else { fallbacks().then(done); }
    });
  }
  function loadPoster(imgEl, url) {
    url = safeUrl(url);
    if (!url) return;
    imgEl.onload = function () { imgEl.style.display = 'block'; };
    imgEl.onerror = function () { imgEl.style.display = 'none'; };
    imgEl.src = url;
  }

  /* ═══ SKELETON ═══════════════════════════════════════════════════════════ */
  var mount = document.getElementById('dks-shelf');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'dks-shelf';
    (document.currentScript && document.currentScript.parentNode || document.body).appendChild(mount);
  }
  /* The two Simkl-backed sections; omitted from the card while VIDEO_ENABLED
     is false so nothing renders a stale or empty video panel. */
  var VIDEO_SECTIONS_HTML =
      '<div class="dks-section">' +
        '<div class="dks-sec-head">' +
          '<span class="dks-sec-label">Recently watched</span>' +
        '</div>' +
        '<div class="dks-strip" id="dks-watch-strip"></div>' +
        '<div class="dks-zone" id="dks-watch-zone">' +
          '<div class="dks-caret" id="dks-watch-caret"></div>' +
          '<div class="dks-prompt"><span>Hover a poster for progress + platform links</span></div>' +
          '<div class="dks-detail" id="dks-watch-detail"></div>' +
        '</div>' +
      '</div>' +
      '<div class="dks-section">' +
        '<div class="dks-sec-head">' +
          '<span class="dks-sec-label">Ratings &amp; reviews</span>' +
          '<select id="dks-sort" aria-label="Sort ratings">' +
            '<option value="high">Highest rated</option>' +
            '<option value="low">Lowest rated</option>' +
            '<option value="az">Title A–Z</option>' +
          '</select>' +
        '</div>' +
        '<div class="dks-filters" id="dks-fav-filters">' +
          '<button class="dks-chip active" data-f="all">All</button>' +
          '<button class="dks-chip" data-f="anime">Anime</button>' +
          '<button class="dks-chip" data-f="tv">TV Shows</button>' +
          '<button class="dks-chip" data-f="movies">Movies</button>' +
        '</div>' +
        '<div class="dks-filters" id="dks-toggles">' +
          '<button class="dks-chip" id="dks-hearts" aria-pressed="false"><span aria-hidden="true">♥</span> Favorites</button>' +
          '<button class="dks-chip" id="dks-reviews" aria-pressed="false">Reviews only</button>' +
        '</div>' +
        '<div id="dks-rating-status" role="status"></div>' +
        '<div class="dks-strip" id="dks-fav-strip"></div>' +
        '<div class="dks-zone" id="dks-fav-zone">' +
          '<div class="dks-caret" id="dks-fav-caret"></div>' +
          '<div class="dks-prompt"><span>Hover a poster for rating + platform links</span></div>' +
          '<div class="dks-detail" id="dks-fav-detail"></div>' +
        '</div>' +
      '</div>';

  mount.innerHTML =
    '<div class="dks-card">' +
      '<div class="dks-header">' +
        '<span class="dks-title">Dalek’s Shelf</span>' +
        '<span class="dks-src">' +
          (VIDEO_ENABLED
            ? '<a class="dks-src-link" href="' + SIMKL_PROFILE_URL + '" target="_blank" rel="noopener noreferrer">Simkl</a> · '
            : '') +
          '<a class="dks-src-link" href="https://listenbrainz.org/user/Dalek.coffee/stats/?range=year" target="_blank" rel="noopener noreferrer">ListenBrainz</a>' +
        '</span>' +
      '</div>' +
      '<div class="dks-np idle" id="dks-np">' +
        '<button type="button" disabled aria-controls="dks-np-body" class="dks-np-head" id="dks-np-head">' +
          '<span class="dks-np-left">' +
            '<span class="dks-np-dot"></span>' +
            '<span class="dks-np-label" id="dks-np-label">Checking…</span>' +
            '<span class="dks-np-sub dks-hide" id="dks-np-sub"></span>' +
          '</span>' +
          '<span class="dks-np-chev dks-hide" id="dks-np-chev">▾</span>' +
        '</button>' +
        '<div class="dks-np-body" id="dks-np-body">' +
          '<div class="dks-np-grid">' +
            '<div class="dks-tile dks-tile-64" id="dks-np-tile"><span id="dks-np-code"></span><img id="dks-np-img" alt=""></div>' +
            '<div style="min-width:0">' +
              '<div class="dks-np-title" id="dks-np-title"></div>' +
              '<div class="dks-np-artist" id="dks-np-artist"></div>' +
            '</div>' +
          '</div>' +
          '<div class="dks-np-btns dks-btns" id="dks-np-btns"></div>' +
        '</div>' +
      '</div>' +
      '<div class="dks-section">' +
        '<div class="dks-sec-head">' +
          '<span class="dks-sec-label">Top listens</span>' +
          '<div class="dks-tabs" id="dks-tabs">' +
            '<button class="dks-tab" data-r="this_month">Month</button>' +
            '<button class="dks-tab active" data-r="this_year">Year</button>' +
            '<button class="dks-tab" data-r="all_time">All Time</button>' +
          '</div>' +
        '</div>' +
        '<div class="dks-list" id="dks-list"></div>' +
      '</div>' +
      (VIDEO_ENABLED ? VIDEO_SECTIONS_HTML : '') +
    '</div>';

  function el(id) { return document.getElementById(id); }

  /* ═══ UNIFIED NOW PLAYING (music + Plex, latest activity wins) ════════════ */
  /* ─── Discord presence (shared with HeaderStatus / MusicEmbed) ────────────
   * Resolves to true when the header would read OFFLINE, using the same rule
   * as HeaderStatus/embed.js: ONLINE if the main account is streaming, the
   * work account is online, or the main status is anything but 'offline'.
   * A failed or malformed Lanyard response counts as offline. Memoised on
   * window.__dalekPresence (30 s) so embeds on one page share one request pair. */
  function discordPresence() {
    var memo = window.__dalekPresence;
    if (memo && memo.promise && Date.now() - memo.at < 30000) return memo.promise;
    function lanyard(id) {
      return fetch('https://api.lanyard.rest/v1/users/' + id)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.data) throw new Error('bad lanyard response');
          return j.data;
        });
    }
    var p = Promise.all([lanyard('1476219861289144394'), lanyard('252367431274725377')])
      .then(function (res) {
        var work = res[0], main = res[1];
        var acts = main.activities || [];
        for (var i = 0; i < acts.length; i++) if (acts[i].type === 1) return false;
        if (work.discord_status === 'online') return false;
        return main.discord_status === 'offline';
      })
      .catch(function () { return true; });
    window.__dalekPresence = { at: Date.now(), promise: p };
    return p;
  }

  var npOpen = true;
  /* The live rows mirror the header: nothing reads "Now Playing" / "Now Watching"
     while the header says OFFLINE. discordOffline starts true so the rows stay
     hidden until Lanyard confirms otherwise. Discord's Invisible status also
     reads as offline on Lanyard, so it hides them too. Display-only - the polls
     keep running. Not applied in MOCK. */
  var liveState = {
    music: { active: false, key: null, track: null, changedAt: 0 },
    video: { active: false, key: null, data: null, changedAt: 0 },
    discordOffline: !MOCK
  };
  var liveRenderedKey = null;

  /* The idle row reads "Checking…" until the first check settles, because
     "Nothing Playing" is not yet known to be true: either Discord resolved as
     offline, or it resolved and both first polls came back (in any way). Latched,
     so later polls never go back to "Checking…". */
  var firstCheck = {
    presence: MOCK,
    music: false,
    video: !VIDEO_ENABLED || (!MOCK && !N8N_MEDIA_FEED_WEBHOOK),
    done: false
  };
  function firstCheckDone() {
    if (!firstCheck.done) {
      firstCheck.done = firstCheck.presence &&
        (liveState.discordOffline || (firstCheck.music && firstCheck.video));
    }
    return firstCheck.done;
  }

  el('dks-np-head').addEventListener('click', function () {
    if (el('dks-np').classList.contains('idle')) return;
    npOpen = !npOpen;
    syncNpChrome();
  });

  function refreshPresence() {
    if (MOCK) return;
    discordPresence().then(function (off) {
      if (off !== liveState.discordOffline || !firstCheck.presence) {
        firstCheck.presence = true;
        liveState.discordOffline = off;
        updateLiveStrip();
      }
    });
  }

  function currentLiveMode() {
    if (liveState.discordOffline) return null;
    var m = liveState.music, v = liveState.video;
    if (m.active && v.active) return (v.changedAt >= m.changedAt) ? 'video' : 'music';
    if (m.active) return 'music';
    if (v.active) return 'video';
    return null;
  }

  function syncNpChrome() {
    var mode = currentLiveMode();
    var np = el('dks-np');
    var sub = el('dks-np-sub');
    var chev = el('dks-np-chev');
    var body = el('dks-np-body');
    el('dks-np-head').disabled = !mode;
    el('dks-np-head').setAttribute('aria-expanded', String(!!mode && npOpen));
    if (!mode) {
      np.classList.add('idle');
      el('dks-np-label').textContent = firstCheckDone() ? 'Nothing Playing' : 'Checking…';
      sub.classList.add('dks-hide');
      chev.classList.add('dks-hide');
      body.classList.remove('open');
      return;
    }
    np.classList.remove('idle');
    el('dks-np-label').textContent = mode === 'music' ? 'Now Playing' : 'Now Watching';
    chev.classList.remove('dks-hide');
    chev.textContent = npOpen ? '▾' : '▸';
    body.classList.toggle('open', npOpen);
    var title = mode === 'music'
      ? (liveState.music.track ? liveState.music.track.track_metadata.track_name : '')
      : (liveState.video.data ? liveState.video.data.title : '');
    sub.textContent = '- ' + title;
    sub.classList.toggle('dks-hide', npOpen);
  }

  function updateLiveStrip() {
    firstCheckDone(); /* latch even while something is live */
    var mode = currentLiveMode();
    syncNpChrome();
    if (!mode) { liveRenderedKey = null; return; }

    var key = mode + ':' + (mode === 'music' ? liveState.music.key : liveState.video.key);
    if (key === liveRenderedKey) return;
    liveRenderedKey = key;

    var img = el('dks-np-img');
    img.style.display = 'none';
    img.removeAttribute('src');
    delete img.dataset.fallbackTried;

    if (mode === 'music') {
      var md = liveState.music.track.track_metadata;
      el('dks-np-code').textContent = codeFor(md.track_name);
      el('dks-np-title').textContent = md.track_name;
      el('dks-np-artist').textContent = md.artist_name;
      fillBtns(el('dks-np-btns'), musicBtnDefs(md.track_name, md.artist_name));
      loadCoverArt(img, md.artist_name, md.track_name, md.release_name, getCoverInfo(liveState.music.track));
    } else {
      var d = liveState.video.data;
      var sub;
      if (d.type === 'movie') {
        sub = 'Film';
      } else {
        sub = (d.season && d.season > 1 ? 'S' + d.season + ' · ' : '') + 'EP ' + (d.episode || '?');
        if (d.totalEpisodes) sub += ' / ' + d.totalEpisodes;
        if (d.episodeTitle) sub += ' - ' + d.episodeTitle;
      }
      el('dks-np-code').textContent = codeFor(d.title);
      el('dks-np-title').textContent = d.title || 'Unknown';
      el('dks-np-artist').textContent = sub;
      fillBtns(el('dks-np-btns'), mediaBrandDefs(d));
      loadPoster(img, d.poster);
    }
  }

  /* ── Music now-playing poll (3.5 min, visibility-aware) ── */
  var npTimer = null;
  var NP_INTERVAL = 210000;
  function scheduleNextPoll(delay) {
    if (MOCK) return;
    clearTimeout(npTimer);
    npTimer = setTimeout(function () {
      if (!document.hidden) pollNowPlaying();
      else scheduleNextPoll(NP_INTERVAL);
    }, delay !== undefined ? delay : NP_INTERVAL);
  }
  function applyMusicNP(d) {
    firstCheck.music = true;
    var track = (d && d.playing) ? d.track : null;
    var key = (track && track.track_metadata)
      ? track.track_metadata.track_name + '||' + track.track_metadata.artist_name
      : null;
    if (key !== liveState.music.key) liveState.music.changedAt = Date.now();
    liveState.music.key = key;
    liveState.music.active = !!key;
    liveState.music.track = key ? track : null;
    updateLiveStrip();
  }
  function pollNowPlaying() {
    if (MOCK) { applyMusicNP(mockMusicNP()); return; }
    refreshPresence();
    fetch(N8N_NP_WEBHOOK + '?range=now_playing&t=' + Date.now())
      .then(function (r) {
        if (!r.ok) { scheduleNextPoll(); return null; }
        scheduleNextPoll();
        return r.json();
      })
      .then(function (d) {
        if (d) applyMusicNP(d);
        else { firstCheck.music = true; updateLiveStrip(); }
      })
      .catch(function () { scheduleNextPoll(); firstCheck.music = true; updateLiveStrip(); });
  }

  /* ── Now-watching poll (30 s; server caches 20 s) ──────────────────────────
     Backed by the Plex webhook state n8n holds, not by Simkl: Plex pushes
     media.play / pause / resume / stop as they happen, so this row goes live
     the moment playback starts. A Simkl-backed version could only ever light
     up at the 90% scrobble mark. */
  var nwTimer = null;
  var NW_INTERVAL = 30000;
  function scheduleNextNWPoll(delay) {
    if (MOCK) return;
    clearTimeout(nwTimer);
    nwTimer = setTimeout(function () {
      if (!document.hidden) pollNowWatching();
      else scheduleNextNWPoll(NW_INTERVAL);
    }, delay !== undefined ? delay : NW_INTERVAL);
  }
  function applyVideoNW(d) {
    firstCheck.video = true;
    var active = !!(d && d.watching);
    liveState.video.active = active;
    liveState.video.data = active ? d : null;
    liveState.video.key = active ? (d.title + ':' + (d.season || '') + ':' + (d.episode || '')) : null;
    if (d && d.updated_at) liveState.video.changedAt = d.updated_at;
    updateLiveStrip();
  }
  function pollNowWatching() {
    if (!VIDEO_ENABLED) return;
    if (MOCK) { applyVideoNW(mockVideoLive()); return; }
    if (!N8N_MEDIA_FEED_WEBHOOK) return;
    refreshPresence();
    fetch(N8N_MEDIA_FEED_WEBHOOK + '?range=now&t=' + Date.now())
      .then(function (r) {
        if (!r.ok) { scheduleNextNWPoll(); return null; }
        scheduleNextNWPoll();
        return r.json();
      })
      .then(function (d) {
        if (d) applyVideoNW(d);
        else { firstCheck.video = true; updateLiveStrip(); }
      })
      .catch(function () { scheduleNextNWPoll(); firstCheck.video = true; updateLiveStrip(); });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      refreshPresence();
      clearTimeout(npTimer); pollNowPlaying();
      clearTimeout(nwTimer); pollNowWatching();
    }
  });

  /* ═══ TOP LISTENS ══════════════════════════════════════════════════════════ */
  var dataCache = {};
  var currentRange = 'this_year';

  el('dks-tabs').addEventListener('click', function (e) {
    var r = e.target.dataset && e.target.dataset.r;
    if (!r || r === currentRange) return;
    var tabs = el('dks-tabs').querySelectorAll('.dks-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('active');
    e.target.classList.add('active');
    currentRange = r;
    loadMusic(r);
  });

  function buildMusicRow(t, idx) {
    var meta = t.track_metadata || t;
    var name = meta.track_name || 'Unknown';
    var artist = meta.artist_name || 'Unknown';
    var album = meta.release_name || '';

    var entry = document.createElement('details');
    var row = document.createElement('summary'); row.className = 'dks-row';

    var rank = document.createElement('span'); rank.className = 'dks-rank'; rank.textContent = idx + 1;

    var tile = document.createElement('span'); tile.className = 'dks-tile dks-tile-60';
    var code = document.createElement('span'); code.textContent = codeFor(name);
    var img = document.createElement('img'); img.alt = '';
    tile.appendChild(code); tile.appendChild(img);

    var info = document.createElement('span'); info.className = 'dks-row-info';
    var title = document.createElement('span'); title.className = 'dks-row-title'; title.textContent = name;
    var art = document.createElement('span'); art.className = 'dks-row-artist'; art.textContent = artist;
    var btns = document.createElement('span'); btns.className = 'dks-row-btns dks-btns';
    fillBtns(btns, musicBtnDefs(name, artist));
    info.appendChild(title); info.appendChild(art);

    var plays = document.createElement('span'); plays.className = 'dks-plays';
    plays.textContent = t.listen_count || '0';
    var unit = document.createElement('span');
    unit.textContent = Number(t.listen_count) === 1 ? 'play' : 'plays';
    plays.appendChild(unit);

    row.appendChild(rank); row.appendChild(tile); row.appendChild(info); row.appendChild(plays);

    entry.appendChild(row); entry.appendChild(btns);
    var coverInfo = getCoverInfo(t);
    /* The stagger spares the lookup APIs; a direct URL needs no lookup. */
    function loadArt() { loadCoverArt(img, artist, name, album, coverInfo); }
    if (coverInfo && coverInfo.type === 'direct') loadArt();
    else setTimeout(loadArt, idx * 80);
    return entry;
  }

  var shownMusic = ''; /* range + tracks currently in the list */
  function musicSignature(tracks, range) { return range + JSON.stringify(tracks); }

  /* ─── Last good Top listens, kept across visits ──────────────────────────
   * The webhook can take many seconds, so the stored copy renders first and the
   * fetch refreshes it. Storage may be blocked, full or hand-edited: every
   * access is guarded and the content is treated as untrusted. */
  var STORE_PREFIX = 'dks-top:';
  var STORE_MAX_AGE = 30 * 86400000;
  function readStored(range) {
    try {
      var s = JSON.parse(window.localStorage.getItem(STORE_PREFIX + range));
      if (!s || typeof s.at !== 'number' || !Array.isArray(s.tracks) || !s.tracks.length) return null;
      var now = new Date(), at = new Date(s.at);
      if (!(now - at < STORE_MAX_AGE)) return null;
      /* last month's "Month" and last year's "Year" are the wrong list */
      if (range !== 'all_time' && at.getUTCFullYear() !== now.getUTCFullYear()) return null;
      if (range === 'this_month' && at.getUTCMonth() !== now.getUTCMonth()) return null;
      var ok = s.tracks.every(function (t) { return !!t && typeof t === 'object' && !Array.isArray(t); });
      return ok ? s.tracks : null;
    } catch (e) { return null; }
  }
  function writeStored(range, tracks) {
    try {
      window.localStorage.setItem(STORE_PREFIX + range, JSON.stringify({ at: Date.now(), tracks: tracks }));
    } catch (e) {}
  }

  function renderMusic(tracks, range) {
    shownMusic = musicSignature(tracks, range);
    var list = el('dks-list');
    list.innerHTML = '';
    if (!tracks || !tracks.length) {
      var empty = document.createElement('div');
      empty.className = 'dks-empty';
      empty.textContent = range === 'this_month'
        ? 'Monthly stats are still processing - check back soon'
        : 'No listens for this range yet';
      list.appendChild(empty);
      return;
    }
    for (var i = 0; i < tracks.length; i++) list.appendChild(buildMusicRow(tracks[i], i));
  }

  function loadMusic(range) {
    if (dataCache[range]) { renderMusic(dataCache[range], range); return; }
    if (MOCK) { dataCache[range] = mockTracks(range); renderMusic(dataCache[range], range); return; }

    var stored = readStored(range);
    if (stored) renderMusic(stored, range);
    else renderListPlaceholders(); /* not the previous tab's songs */

    var url = N8N_STATS_WEBHOOK
      ? N8N_STATS_WEBHOOK + '?range=' + encodeURIComponent(range) + '&t=' + Date.now()
      : 'https://api.listenbrainz.org/1/stats/user/' + LB_USER + '/recordings?range=' + range + '&count=10';

    fetch(url)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        var tracks = d.tracks || (d.payload && d.payload.recordings) || [];
        var empty = !tracks || !tracks.length;
        if (empty && stored) return; /* keep the stored copy on screen */
        dataCache[range] = tracks;
        if (!empty) writeStored(range, tracks);
        /* unchanged rows are left alone, so an open one stays open */
        if (range === currentRange && musicSignature(tracks, range) !== shownMusic) renderMusic(tracks, range);
      })
      .catch(function () {});
  }

  /* ═══ POSTER STRIPS (Recently watched / Favorites) ══════════════════════ */
  var POSTER_PITCH = 118; /* 104 poster + 14 gap */
  var RECENT_LIMIT = 10;  /* Recent shows the 10 most recent; the 11th tile links to Simkl */
  var SIMKL_HISTORY_URL = SIMKL_PROFILE_URL;
  var stripState = { watch: { idx: 0, entries: [] }, fav: { idx: 0, entries: [] } };

  /* ─── Best Of category filter (All / Anime / TV Shows / Movies) ──────────
   * Categories intentionally overlap: an anime film (e.g. Perfect Blue) shows
   * under both Anime and Movies; TV Shows means non-anime series only. */
  var favFilter = 'all';
  var ratings = [];
  function matchesFavFilter(e) {
    if (el('dks-hearts').getAttribute('aria-pressed') === 'true' && !e.favorite) return false;
    if (el('dks-reviews').getAttribute('aria-pressed') === 'true' && !e.note) return false;
    if (favFilter === 'all') return true;
    var kind = String(e.kind || '').toUpperCase();
    var isMovie = e.type === 'movie' || kind.indexOf('FILM') !== -1 || kind.indexOf('MOVIE') !== -1;
    if (favFilter === 'anime')  return !!e.isAnime;
    if (favFilter === 'movies') return isMovie;
    return !isMovie && !e.isAnime; /* tv */
  }

  /* Recent watch progress - how far through the series this watch sits, so a
     viewer can read "finished" (full bar) vs "dropped" (partial + stale time).
     When the feed didn't send series totals on the recent entry, borrow them
     from the Watching feed (loaded at init) if the same show is there;
     otherwise the bar is hidden gracefully (known: false). */
  function findWatchingMatch(title) {
    var list = dataCache['feed_watching'];
    if (!list || !title) return null;
    var t = String(title).toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].title || '').toLowerCase() === t) return list[i];
    }
    return null;
  }

  function recentProgress(e) {
    if (!e) return { known: false };
    /* A movie in Recent history is always a finished sitting (Simkl only logs
       it once the scrobble completes at 90%) - full bar, same visual as a
       finished series. */
    if (e.type === 'movie') return { known: true, pct: 100, done: true, movie: true };
    /* dropped / on hold / gone stale in Simkl's Watching list: never guess
       "finished" for these, even when absent from the Watching feed. */
    var status = (e.status === 'dropped' || e.status === 'hold' || e.status === 'stale') ? e.status : null;
    var watched = e.epWatched, total = e.epTotal;
    if (!total) {
      var watching = dataCache['feed_watching'];
      var w = findWatchingMatch(e.title);
      if (w && w.epTotal) { watched = w.epWatched; total = w.epTotal; }
      else if (watching && !w && !status) {
        /* Watching lists every show with watched < aired episodes, so a series
           in Recent that's absent from it is watched to the end of what's
           aired - full bar, even though the feed sent no episode counts. Only
           inferred once the Watching feed has actually loaded (guard above),
           so a slow/failed fetch can't mark everything finished. */
        return { known: true, pct: 100, done: true, inferred: true };
      }
    }
    if (!total) return { known: false, status: status };
    watched = watched || 0;
    var pct = Math.max(0, Math.min(100, Math.round((watched / total) * 100)));
    return { known: true, pct: pct, watched: watched, total: total, done: watched >= total && !status, status: status };
  }

  function caretUpdate(kind) {
    var st = stripState[kind];
    var strip = el('dks-' + kind + '-strip');
    el('dks-' + kind + '-caret').style.left = (st.idx * POSTER_PITCH + 45 - strip.scrollLeft) + 'px';
  }

  function epLabel(e) {
    if (e.type === 'movie') return 'Movie';
    var s = (e.season && e.season > 1 ? 'S' + e.season + ' · ' : '') + 'E' + (e.number || '?');
    if (e.episodeTitle) s += ' - ' + e.episodeTitle;
    return s;
  }

  function fillRecentDetail(e) {
    var d = el('dks-watch-detail');
    var prog = recentProgress(e);
    d.innerHTML =
      '<div class="dks-d-row1"><span class="dks-d-title"></span><span class="dks-d-ep"></span></div>' +
      (prog.known ? '<div class="dks-d-bar"><div class="dks-bar-fill"></div></div>' : '') +
      '<div class="dks-d-meta-row"><span class="dks-d-meta"></span><div class="dks-btns"></div></div>';
    d.querySelector('.dks-d-title').textContent = e.title;
    var epText = epLabel(e);
    if (prog.known) epText += ' · ' + prog.pct + '%';
    d.querySelector('.dks-d-ep').textContent = epText;
    if (prog.known) d.querySelector('.dks-bar-fill').style.width = prog.pct + '%';
    var meta = [e.kind || 'SERIES'];
    if (prog.movie) meta.push('WATCHED');
    else if (prog.status) {
      meta.push(prog.status === 'hold' ? 'ON HOLD' : 'DROPPED');
      if (prog.known) meta.push(prog.watched + ' / ' + prog.total + ' EP');
    }
    else if (prog.inferred) meta.push('FINISHED'); /* complete, but ep counts unknown */
    else if (prog.known) meta.push(prog.watched + ' / ' + prog.total + ' EP' + (prog.done ? ' · FINISHED' : ''));
    meta.push(relTime(e.watchedAt) || 'recently');
    d.querySelector('.dks-d-meta').textContent = meta.join(' · ');
    fillBtns(d.querySelector('.dks-btns'), mediaBrandDefs(e));
  }

  /* Simkl memos/reviews flagged as containing spoilers (→ noteSpoiler) blur in
     full; review text can also carry inline [spoiler]…[/spoiler] tags, which
     blur per-segment. Click (or Enter/Space) reveals. */
  var SPOILER_TAG_RE = /\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi;
  function renderNote(noteEl, hintEl, e) {
    var note = e.note || '';
    noteEl.innerHTML = '';
    noteEl.classList.toggle('dks-hide', !note);
    var spoilerEls = [];

    function syncHint() {
      var pending = false;
      for (var i = 0; i < spoilerEls.length; i++) {
        if (!spoilerEls[i].classList.contains('revealed')) { pending = true; break; }
      }
      hintEl.textContent = pending ? 'Spoiler - click blurred text to reveal' : '';
      hintEl.classList.toggle('dks-hide', !pending);
    }

    function addText(text) {
      if (text) noteEl.appendChild(document.createTextNode(text));
    }
    function addSpoiler(text) {
      if (!text) return;
      var s = document.createElement('span');
      s.className = 'dks-spoiler';
      s.textContent = text;
      s.setAttribute('role', 'button');
      s.setAttribute('tabindex', '0');
      s.title = 'Spoiler - click to reveal';
      s.setAttribute('aria-label', 'Spoiler - press to reveal');
      function toggle() { s.classList.toggle('revealed'); syncHint(); }
      s.addEventListener('click', function (ev) { ev.stopPropagation(); toggle(); });
      s.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') { ev.preventDefault(); toggle(); }
      });
      spoilerEls.push(s);
      noteEl.appendChild(s);
    }

    if (note) {
      SPOILER_TAG_RE.lastIndex = 0;
      if (e.noteSpoiler) {
        /* whole review is sensitive - strip inline tags, blur everything */
        addSpoiler(note.replace(SPOILER_TAG_RE, '$1'));
      } else if (SPOILER_TAG_RE.test(note)) {
        SPOILER_TAG_RE.lastIndex = 0;
        var last = 0, m;
        while ((m = SPOILER_TAG_RE.exec(note))) {
          addText(note.slice(last, m.index));
          addSpoiler(m[1]);
          last = m.index + m[0].length;
        }
        addText(note.slice(last));
      } else {
        addText(note);
      }
    }
    syncHint();
  }

  function fillFavDetail(e) {
    var d = el('dks-fav-detail');
    d.innerHTML =
      '<div class="dks-d-row1"><span class="dks-d-title"></span><span class="dks-d-score"></span></div>' +
      '<div class="dks-d-meta fav"></div>' +
      '<div class="dks-d-note"></div>' +
      '<div class="dks-spoiler-hint dks-hide"></div>' +
      '<div class="dks-d-notedate"></div>' +
      '<div class="dks-btns"></div>';
    d.querySelector('.dks-d-title').textContent = e.displayTitle || e.title;
    var scoreEl = d.querySelector('.dks-d-score');
    if (e.score) {
      scoreEl.innerHTML = '<span class="dks-score-val"></span><span class="dks-score-max">/10</span>';
      scoreEl.querySelector('.dks-score-val').textContent = scoreText(e.score);
      scoreEl.title = scoreText(e.score) + ' out of 10';
    } else {
      scoreEl.textContent = '-';
      scoreEl.removeAttribute('title');
    }
    d.querySelector('.dks-d-meta').textContent = e.meta || (e.kind || '');
    renderNote(d.querySelector('.dks-d-note'), d.querySelector('.dks-spoiler-hint'), e);
    var dateEl = d.querySelector('.dks-d-notedate');
    var showDate = e.note && e.noteDate;
    dateEl.textContent = showDate ? 'Reviewed ' + e.noteDate : '';
    dateEl.classList.toggle('dks-hide', !showDate);
    fillBtns(d.querySelector('.dks-btns'), mediaBrandDefs(e));
  }

  function selectPoster(kind, idx) {
    var st = stripState[kind];
    st.idx = idx;
    var strip = el('dks-' + kind + '-strip');
    var posters = strip.querySelectorAll('.dks-poster');
    for (var i = 0; i < posters.length; i++) posters[i].classList.toggle('ring', i === idx);
    el('dks-' + kind + '-zone').classList.add('live');
    caretUpdate(kind);
    if (kind === 'watch') {
      fillRecentDetail(st.entries[idx]);
    } else fillFavDetail(st.entries[idx]);
  }

  function renderStrip(kind, entries) {
    var st = stripState[kind];
    var all = entries || [];
    var hadAny = all.length > 0;
    if (kind === 'fav') all = all.filter(matchesFavFilter).sort(compareRatings);
    // Sort before limiting the shelf to the newest ten titles.
    var isRecent = kind === 'watch';
    if (isRecent) all = all.slice().sort(function (a, b) { return (b.watchedAt || 0) - (a.watchedAt || 0); });
    st.entries = isRecent ? all.slice(0, RECENT_LIMIT) : all;
    st.idx = 0;
    var strip = el('dks-' + kind + '-strip');
    var zone = el('dks-' + kind + '-zone');
    strip.innerHTML = '';
    strip.scrollLeft = 0;
    zone.classList.remove('live');

    if (!st.entries.length) {
      var empty = document.createElement('div');
      empty.className = 'dks-empty';
      empty.style.width = '100%';
      empty.textContent = kind === 'fav' && hadAny
        ? 'No titles match these filters.'
        : ((N8N_MEDIA_FEED_WEBHOOK || MOCK) ? 'Nothing here yet' : 'Media feed not configured yet');
      strip.appendChild(empty);
      zone.classList.add('dks-hide');
      return;
    }
    zone.classList.remove('dks-hide');

    st.entries.forEach(function (e, i) {
      var wrap = document.createElement('div'); wrap.className = 'dks-poster-wrap';
      var poster = document.createElement('div'); poster.className = 'dks-poster';
      var code = document.createElement('span'); code.textContent = codeFor(e.title);
      poster.appendChild(code);
      var img = document.createElement('img'); img.alt = '';
      poster.appendChild(img);
      loadPoster(img, e.poster);

      if (isRecent) {
        var rprog = recentProgress(e);
        var rol = document.createElement('div'); rol.className = 'dks-poster-ol';
        var rrow = document.createElement('div'); rrow.className = 'dks-ol-row';
        var rlab = document.createElement('span'); rlab.className = 'dks-ol-ep';
        rlab.textContent = e.type === 'movie' ? 'MOVIE' : ('S' + (e.season || 1) + 'E' + (e.number || '?'));
        var rtime = document.createElement('span'); rtime.className = 'dks-ol-ep';
        rtime.textContent = relTime(e.watchedAt) || '';
        rrow.appendChild(rlab); rrow.appendChild(rtime);
        rol.appendChild(rrow);
        /* Progress bar tells "finished" (full) from "dropped" (partial) at a glance;
           recentProgress never reports a dropped / held / stale show as full. */
        if (rprog.known) {
          var rbar = document.createElement('div'); rbar.className = 'dks-bar';
          var rfill = document.createElement('div'); rfill.className = 'dks-bar-fill';
          rfill.style.width = rprog.pct + '%';
          rbar.appendChild(rfill);
          rol.appendChild(rbar);
        }
        poster.appendChild(rol);
      } else if (e.score) {
        var badge = document.createElement('span'); badge.className = 'dks-badge';
        badge.textContent = '★' + scoreText(e.score);
        poster.appendChild(badge);
      }

      if (!isRecent && (e.favorite || e.note)) {
        var marks = document.createElement('span');
        marks.className = 'dks-marks';
        marks.innerHTML = (e.favorite ? '<span title="Favorite">♥</span>' : '') +
          (e.note ? '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><title>Written review</title><path d="M2 3h16v11h-8l-5 4v-4H2zM5 7h10M5 10h6"/></svg>' : '');
        poster.appendChild(marks);
      }
      var title = document.createElement('div'); title.className = 'dks-poster-title';
      title.textContent = e.displayTitle || e.title;

      wrap.appendChild(poster); wrap.appendChild(title);
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('aria-label', title.textContent + (isRecent ? '' :
        (e.score ? ', ' + scoreText(e.score) + ' out of 10' : '') +
        (e.favorite ? ', favorite' : '') + (e.note ? ', written review' : '')));
      wrap.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectPoster(kind, i);
        }
      });
      wrap.addEventListener('mouseenter', function () { selectPoster(kind, i); });
      wrap.addEventListener('click', function () { selectPoster(kind, i); }); /* touch */
      strip.appendChild(wrap);
    });

    /* Recent's 11th tile: a "see more" card linking to the full Simkl history. */
    if (isRecent) strip.appendChild(buildSeeMore());

    /* Final prototype behavior: poster 0 pre-selected (ring + caret + detail),
       so the panel is populated without hover - required on touch devices. */
    selectPoster(kind, 0);
  }

  function buildSeeMore() {
    var wrap = document.createElement('div'); wrap.className = 'dks-poster-wrap dks-seemore';
    var a = document.createElement('a'); a.className = 'dks-seemore-box';
    a.href = SIMKL_HISTORY_URL; a.target = '_blank'; a.rel = 'noopener noreferrer';
    var arrow = document.createElement('span'); arrow.className = 'dks-seemore-arrow'; arrow.textContent = '→';
    var txt = document.createElement('span'); txt.className = 'dks-seemore-txt'; txt.textContent = 'See More';
    a.appendChild(arrow); a.appendChild(txt);
    var title = document.createElement('div'); title.className = 'dks-poster-title'; title.textContent = 'On Simkl';
    wrap.appendChild(a); wrap.appendChild(title);
    return wrap;
  }

  /* keep the caret glued to its poster while the strip scrolls (bound once) */
  if (VIDEO_ENABLED) {
    ['watch', 'fav'].forEach(function (kind) {
      el('dks-' + kind + '-strip').addEventListener('scroll', function () { caretUpdate(kind); }, { passive: true });
    });
  }

  function fetchEntries(range) {
    if (MOCK) return Promise.resolve(mockFeedEntries(range));
    return fetch(N8N_MEDIA_FEED_WEBHOOK + '?range=' + range + '&t=' + Date.now())
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { return ((d && d.entries) || []).map(normalizeEntry); });
  }

  function loadRecent() {
    if (!MOCK && !N8N_MEDIA_FEED_WEBHOOK) { renderStrip('watch', []); return; }
    fetchEntries('recent').then(function (entries) {
      renderStrip('watch', entries);

      // Watching only supplements missing episode totals. Never show its backlog.
      if (!stripState.watch.entries.some(function (e) {
        return e.type !== 'movie' && !e.epTotal;
      })) return;
      fetchEntries('watching').then(function (progress) {
        dataCache.feed_watching = progress;
        var selected = stripState.watch.idx;
        var strip = el('dks-watch-strip');
        var offset = strip.scrollLeft;
        renderStrip('watch', entries);
        strip.scrollLeft = offset;
        selectPoster('watch', selected);
      }, function () { /* Recent history remains usable without progress. */ });
    }, function () {
      renderStrip('watch', []);
    });
  }

  function compareRatings(a, b) {
    var sort = el('dks-sort').value;
    if (sort !== 'az') {
      if (sort !== 'latest') {
        if (Boolean(a.score) !== Boolean(b.score)) return a.score ? -1 : 1;
        if (a.score !== b.score) return sort === 'low' ? a.score - b.score : b.score - a.score;
      }
      if (a.ratingTime !== b.ratingTime) return b.ratingTime - a.ratingTime;
    }
    return a.displayTitle.localeCompare(b.displayTitle, 'en', { numeric: true });
  }

  function mergeRatings(groups) {
    var byId = new Map();
    groups.forEach(function (group, index) {
      group.forEach(function (e) {
        if (!e || !e.title) return;
        var simkl = (e.simklUrl || '').match(/simkl\.com\/(anime|movies|tv)\/(\d+)/i);
        var key = simkl ? simkl[1] + '/' + simkl[2] :
          e.simklUrl || e.imdbUrl || JSON.stringify([e.kind, e.title, e.meta]);
        var prev = byId.get(key);
        // Review timestamps describe the text, not the rating.
        var time = toUnix(e.ratedAt || e.rated_at);
        if (prev) {
          if (e.score && (!prev.score || time > prev.ratingTime)) prev.score = Number(e.score);
          prev.ratingTime = Math.max(prev.ratingTime, time);
          if (!prev.note && e.note) {
            prev.note = e.note;
            prev.noteDate = e.noteDate;
          }
          prev.noteSpoiler = prev.noteSpoiler || e.noteSpoiler;
          return;
        }
        var label = e.title;
        // Simkl supplies the same English title for these two seasons.
        if (key === 'anime/784013' && label === 'Mob Psycho 100') label += ' II';
        byId.set(key, Object.assign({}, e, {
          displayTitle: label, favorite: index === 0, score: Number(e.score) || 0, ratingTime: time
        }));
      });
    });
    return Array.from(byId.values());
  }

  function refreshRatings() {
    renderStrip('fav', ratings);
  }

  function loadRatings() {
    if (!MOCK && !N8N_MEDIA_FEED_WEBHOOK) { refreshRatings(); return; }
    var failed = false;
    var ranges = ['favorites', 'toprated', 'rated'];
    Promise.all(ranges.map(function (range) {
      return fetchEntries(range).catch(function () { failed = true; return []; });
    })).then(function (groups) {
      ratings = mergeRatings(groups);
      if (ratings.some(function (e) { return e.ratingTime > 0; })) {
        el('dks-sort').add(new Option('Recently rated', 'latest'));
      }
      if (failed) el('dks-rating-status').textContent = 'Some ratings could not be loaded.';
      refreshRatings();
    });
  }

  if (VIDEO_ENABLED) {
    el('dks-sort').addEventListener('change', refreshRatings);
    var categories = el('dks-fav-filters').querySelectorAll('button');
    categories.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.f === favFilter));
      button.addEventListener('click', function () {
        favFilter = button.dataset.f;
        categories.forEach(function (item) {
          item.classList.toggle('active', item === button);
          item.setAttribute('aria-pressed', String(item === button));
        });
        refreshRatings();
      });
    });
    el('dks-toggles').querySelectorAll('button').forEach(function (button) {
      button.addEventListener('click', function () {
        button.setAttribute('aria-pressed', String(button.classList.toggle('active')));
        refreshRatings();
      });
    });
  }

  /* ═══ MOCK FIXTURES (sandbox only - ?mock=1) ══════════════════════════════ */
  var MOCK_LIVE = qp('live') || 'video';
  var MOCK_NEWER = qp('newer') || 'video';

  function mockMusicNP() {
    if (MOCK_LIVE !== 'music' && MOCK_LIVE !== 'both') return { playing: false, track: null };
    return { playing: true, track: { track_metadata: {
      track_name: 'Drive Off A Bridge', artist_name: 'JAKEY', release_name: 'Romcom'
    } } };
  }

  function mockVideoLive() {
    if (MOCK_LIVE !== 'video' && MOCK_LIVE !== 'both') return { watching: false, updated_at: Date.now() - 3600000 };
    return {
      watching: true, type: 'episode',
      title: 'Frieren: Beyond Journey’s End', episodeTitle: 'The Land Where Souls Rest',
      season: 1, episode: 18, totalEpisodes: 28, kind: 'ANIME', isAnime: true,
      poster: '', simklUrl: 'https://simkl.com/tv/1188266/frieren-beyond-journeys-end',
      imdbUrl: 'https://www.imdb.com/title/tt22248376/',
      updated_at: MOCK_NEWER === 'video' ? Date.now() + 5000 : Date.now() - 600000
    };
  }

  function mockFeedEntries(range) {
    var nowSec = Math.floor(Date.now() / 1000);
    if (range === 'toprated') return [
      { title: 'Mob Psycho 100', kind: 'ANIME', isAnime: true, score: 10, meta: 'ANIME · 37 EP', note: 'ONE writes restraint better than anyone - the whole show builds to quiet moments instead of shouting matches, and it lands every single time because the animation carries the emotion the dialogue refuses to spell out.', noteDate: '14 Mar 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'The Bear', kind: 'SERIES', isAnime: false, score: 10, meta: 'SERIES · 46 EP', note: '', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Vinland Saga', kind: 'ANIME', isAnime: true, score: 9, meta: 'ANIME · 48 EP', note: 'Best redemption arc in anime, full stop. [spoiler]Thorfinn renouncing violence after Askeladd dies is the entire thesis.[/spoiler]', noteDate: '2 Jan 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Dune: Part Two', kind: 'FILM', isAnime: false, score: 9, meta: 'FILM · 2H 46M', note: '', poster: '', simklUrl: '', imdbUrl: '' }
    ];
    if (range === 'rated') return [
      { title: 'Mob Psycho 100', kind: 'ANIME', isAnime: true, score: 10, meta: 'ANIME · 37 EP', note: 'ONE writes restraint better than anyone.', noteDate: '14 Mar 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'The Bear', kind: 'SERIES', isAnime: false, score: 10, meta: 'SERIES · 46 EP', note: '', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Vinland Saga', kind: 'ANIME', isAnime: true, score: 9, meta: 'ANIME · 48 EP', note: 'Best redemption arc in anime, full stop.', noteDate: '2 Jan 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Dune: Part Two', kind: 'FILM', isAnime: false, score: 9, meta: 'FILM · 2H 46M', note: '', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Rick and Morty', kind: 'SERIES', isAnime: false, score: 7, meta: 'SERIES · 82 EP', note: 'Still funny, but it peaked three seasons ago.', noteDate: '5 Jun 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'The Witcher', kind: 'SERIES', isAnime: false, score: 5, meta: 'SERIES · 24 EP', note: 'The timeline gymnastics buried a decent story.', noteDate: '11 Apr 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Ex-Arm', ratedAt: nowSec - 300, kind: 'ANIME', isAnime: true, score: 2, meta: 'ANIME · 12 EP', note: 'Watched it so you don’t have to. Don’t.', noteDate: '1 Apr 2026', poster: '', simklUrl: '', imdbUrl: '' }
    ];
    if (range === 'recent') return [
      { title: 'Frieren: Beyond Journey’s End', kind: 'ANIME', isAnime: true, type: 'episode', season: 1, number: 18, episodeTitle: 'Aura the Guillotine', epWatched: 18, epTotal: 28, watchedAt: nowSec - 3 * 3600, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Rick and Morty', kind: 'SERIES', isAnime: false, type: 'episode', season: 9, number: 2, episodeTitle: 'Rick, Bts, Sev...', epWatched: 82, epTotal: 82, watchedAt: nowSec - 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Blade Runner 2049', kind: 'FILM', isAnime: false, type: 'movie', watchedAt: nowSec - 2 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Dan Da Dan', kind: 'ANIME', isAnime: true, type: 'episode', season: 1, number: 12, episodeTitle: 'Let’s Go to the Cursed House', epWatched: 12, epTotal: 12, watchedAt: nowSec - 4 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      /* Severance ships no totals here on purpose - exercises the fallback that
         borrows series progress from the Watching feed (4/10 there). */
      { title: 'Severance', kind: 'SERIES', isAnime: false, type: 'episode', season: 2, number: 3, episodeTitle: 'Who Is Alive?', epWatched: null, epTotal: null, watchedAt: nowSec - 6 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'One Piece', kind: 'ANIME', isAnime: true, type: 'episode', season: 21, number: 1088, episodeTitle: 'The Battle Ends', epWatched: 1088, epTotal: null, watchedAt: nowSec - 8 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'The Bear', kind: 'SERIES', isAnime: false, type: 'episode', season: 3, number: 6, episodeTitle: 'Napkins', epWatched: 24, epTotal: 28, watchedAt: nowSec - 10 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Perfect Blue', kind: 'FILM', isAnime: true, type: 'movie', watchedAt: nowSec - 12 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Jujutsu Kaisen', kind: 'ANIME', isAnime: true, type: 'episode', season: 2, number: 23, episodeTitle: 'Shibuya Incident', epWatched: 47, epTotal: 47, watchedAt: nowSec - 15 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      /* Arcane ships no totals AND isn't in the Watching mock - exercises the
         "absent from Watching means finished" inference (full bar). */
      { title: 'Arcane', kind: 'SERIES', isAnime: false, type: 'episode', season: 2, number: 9, episodeTitle: 'The Dirt Under Your Nails', epWatched: null, epTotal: null, watchedAt: nowSec - 18 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Vinland Saga', kind: 'ANIME', isAnime: true, type: 'episode', season: 2, number: 4, episodeTitle: 'A Man With No Sword', epWatched: 28, epTotal: 48, watchedAt: nowSec - 21 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Dune: Part Two', kind: 'FILM', isAnime: false, type: 'movie', watchedAt: nowSec - 24 * 86400, poster: '', simklUrl: '', imdbUrl: '' }
    ];
    if (range === 'favorites') return [
      { title: 'Cowboy Bebop', ratedAt: nowSec - 86400, kind: 'ANIME', isAnime: true, score: 10, meta: 'ANIME · 26 EP', note: 'Still the gold standard - every episode is a short film.', noteDate: '9 Feb 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Arcane', kind: 'SERIES', isAnime: false, score: 0, meta: 'SERIES · 18 EP', note: 'The animation ruined every other show for me - and that ending broke me.', noteDate: '21 Nov 2025', noteSpoiler: true, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Vinland Saga', kind: 'ANIME', isAnime: true, score: 9, meta: 'ANIME · 48 EP', note: 'Best redemption arc in anime, full stop. [spoiler]Thorfinn renouncing violence after Askeladd dies is the entire thesis.[/spoiler]', noteDate: '2 Jan 2026', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Blade Runner 2049', kind: 'FILM', isAnime: false, score: 10, meta: 'FILM · 2H 44M', note: '', poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Perfect Blue', kind: 'FILM', isAnime: true, score: 9, meta: 'FILM · 1H 21M', note: 'Watched it once, thought about it for a year.', noteDate: '30 Dec 2025', poster: '', simklUrl: '', imdbUrl: '' }
    ];
    return [
      { title: 'Frieren: Beyond Journey’s End', kind: 'ANIME', isAnime: true, epWatched: 18, epTotal: 28, updatedAt: nowSec - 2 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Jujutsu Kaisen', kind: 'ANIME', isAnime: true, epWatched: 15, epTotal: 23, updatedAt: nowSec - 5 * 3600, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Dan Da Dan', kind: 'ANIME', isAnime: true, epWatched: 7, epTotal: 12, updatedAt: nowSec - 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'Severance', kind: 'SERIES', isAnime: false, epWatched: 4, epTotal: 10, updatedAt: nowSec - 3 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'One Piece', kind: 'ANIME', isAnime: true, epWatched: 1088, epTotal: null, updatedAt: nowSec - 6 * 86400, poster: '', simklUrl: '', imdbUrl: '' },
      { title: 'The Bear', kind: 'SERIES', isAnime: false, epWatched: 5, epTotal: 10, updatedAt: nowSec - 7 * 86400, poster: '', simklUrl: '', imdbUrl: '' }
    ];
  }

  function mockTracks() {
    var mk = function (name, artist, album, count) {
      return { track_metadata: { track_name: name, artist_name: artist, release_name: album }, listen_count: count };
    };
    return [
      mk('Prize Fighter', 'Jean Dawson', 'Glimmer of God', 112),
      mk('Heavy Metal', 'Paris Texas', 'MID AIR', 95),
      mk('Rock A Bye Baby', 'Jean Dawson', 'CHAOS NOW*', 93),
      mk('Superstar Sh*t', 'Dominic Fike', 'Sunburn', 92),
      mk("Darlin'", 'Jean Dawson', 'Pixel Bath', 91),
      mk('DTMF', 'Bad Bunny', 'Debí Tirar Más Fotos', 90)
    ];
  }

  /* ═══ LOADING SKELETON - card renders full-size before any data arrives ═══ */
  function renderListPlaceholders() {
    var list = el('dks-list');
    list.innerHTML = '';
    for (var i = 0; i < 6; i++) {
      var row = document.createElement('div'); row.className = 'dks-row';
      var rank = document.createElement('div'); rank.className = 'dks-rank'; rank.textContent = i + 1;
      var tile = document.createElement('div'); tile.className = 'dks-tile dks-tile-60';
      var info = document.createElement('div'); info.className = 'dks-row-info';
      var l1 = document.createElement('div'); l1.className = 'dks-ph-line'; l1.style.width = (46 - i * 3) + '%';
      var l2 = document.createElement('div'); l2.className = 'dks-ph-line sub'; l2.style.width = (24 + (i % 3) * 5) + '%';
      info.appendChild(l1); info.appendChild(l2);
      row.appendChild(rank); row.appendChild(tile); row.appendChild(info); row.appendChild(document.createElement('div'));
      list.appendChild(row);
    }
  }

  function renderStripPlaceholders(kind) {
    var strip = el('dks-' + kind + '-strip');
    strip.innerHTML = '';
    for (var i = 0; i < 5; i++) {
      var wrap = document.createElement('div'); wrap.className = 'dks-poster-wrap'; wrap.style.cursor = 'default';
      var poster = document.createElement('div'); poster.className = 'dks-poster';
      var title = document.createElement('div'); title.className = 'dks-poster-title';
      var bar = document.createElement('div'); bar.className = 'dks-ph-line sub'; bar.style.width = (55 + (i % 3) * 15) + '%'; bar.style.marginTop = '0';
      title.appendChild(bar);
      wrap.appendChild(poster); wrap.appendChild(title);
      strip.appendChild(wrap);
    }
  }

  /* ═══ INIT ═════════════════════════════════════════════════════════════════ */
  renderListPlaceholders();
  if (VIDEO_ENABLED) {
    renderStripPlaceholders('watch');
    renderStripPlaceholders('fav');
  }
  setTimeout(function () {
    pollNowPlaying();
    loadMusic(currentRange);
    if (VIDEO_ENABLED) {
      pollNowWatching();
      loadRecent();
      loadRatings();
    }
  }, 50);

})();
