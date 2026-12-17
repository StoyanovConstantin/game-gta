/*
 * Dev-only mock of the Yandex Games SDK.
 * Served by Vite for `/sdk.js` in dev; never shipped to the archive.
 * Implements just enough of the real surface to exercise the platform layer.
 */
(function () {
  'use strict';

  var PREFIX = 'ysdk-mock:';
  var listeners = Object.create(null);
  var query = new URLSearchParams(location.search);
  var adsMode = query.get('ads') === 'cancel' || query.get('ads') === 'error' ? query.get('ads') : 'success';

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      /* storage disabled: ignore */
    }
  }

  var playerData = read('playerData', {});
  var playerStats = read('playerStats', {});

  var player = {
    isAuthorized: function () {
      return read('auth', query.get('auth') === '1');
    },
    getUniqueID: function () {
      return 'dev-player';
    },
    getPublicName: function () {
      return 'Dev Courier';
    },
    getMode: function () {
      return 'lite';
    },
    getPayingStatus: function () {
      return 'not_paying';
    },
    getData: function (keys) {
      if (!keys) return Promise.resolve(Object.assign({}, playerData));
      var out = {};
      keys.forEach(function (k) {
        if (k in playerData) out[k] = playerData[k];
      });
      return Promise.resolve(out);
    },
    setData: function (data) {
      Object.assign(playerData, data);
      write('playerData', playerData);
      return Promise.resolve();
    },
    getStats: function (keys) {
      if (!keys) return Promise.resolve(Object.assign({}, playerStats));
      var out = {};
      keys.forEach(function (k) {
        if (k in playerStats) out[k] = playerStats[k];
      });
      return Promise.resolve(out);
    },
    setStats: function (stats) {
      Object.assign(playerStats, stats);
      write('playerStats', playerStats);
      return Promise.resolve();
    },
    incrementStats: function (stats) {
      Object.keys(stats).forEach(function (k) {
        playerStats[k] = (playerStats[k] || 0) + stats[k];
      });
      write('playerStats', playerStats);
      return Promise.resolve();
    }
  };

  function emit(name) {
    (listeners[name] || []).forEach(function (cb) {
      try {
        cb();
      } catch (e) {
        console.error(e);
      }
    });
  }

  function leaderboardEntries(name) {
    var stored = read('lb:' + name, []);
    var bench = [
      { score: 15000, player: { uniqueID: 'mock-1', publicName: 'NEO' } },
      { score: 12400, player: { uniqueID: 'mock-2', publicName: 'VEGA' } },
      { score: 9800, player: { uniqueID: 'mock-3', publicName: 'RAZOR' } },
      { score: 7600, player: { uniqueID: 'mock-4', publicName: 'KIRA' } },
      { score: 5900, player: { uniqueID: 'mock-5', publicName: 'MAGNUM' } },
      { score: 4300, player: { uniqueID: 'mock-6', publicName: 'SUNSET' } },
      { score: 3100, player: { uniqueID: 'mock-7', publicName: 'BOLT' } },
      { score: 2200, player: { uniqueID: 'mock-8', publicName: 'ACE' } }
    ];
    var merged = bench.concat(stored);
    merged.sort(function (a, b) {
      return b.score - a.score;
    });
    return merged.map(function (entry, index) {
      return {
        rank: index + 1,
        score: entry.score,
        player: entry.player
      };
    });
  }

  var sdk = {
    environment: {
      i18n: { lang: new URLSearchParams(location.search).get('lang') || 'ru' },
      app: { id: 'dev-app' }
    },
    features: {
      LoadingAPI: {
        ready: function () {
          console.info('[ysdk-mock] LoadingAPI.ready');
        }
      },
      GameplayAPI: {
        start: function () {
          console.info('[ysdk-mock] GameplayAPI.start');
        },
        stop: function () {
          console.info('[ysdk-mock] GameplayAPI.stop');
        }
      }
    },
    adv: {
      showFullscreenAdv: function (opts) {
        var cb = (opts && opts.callbacks) || {};
        if (cb.onOpen) cb.onOpen();
        setTimeout(function () {
          if (adsMode === 'error') {
            if (cb.onError) cb.onError(new Error('mock ad error'));
          } else if (cb.onClose) {
            cb.onClose(adsMode !== 'cancel');
          }
        }, 600);
      },
      showRewardedVideo: function (opts) {
        var cb = (opts && opts.callbacks) || {};
        if (cb.onOpen) cb.onOpen();
        setTimeout(function () {
          if (adsMode === 'error') {
            if (cb.onError) cb.onError(new Error('mock ad error'));
            return;
          }
          if (adsMode === 'success' && cb.onRewarded) cb.onRewarded();
          setTimeout(function () {
            if (cb.onClose) cb.onClose(adsMode === 'success');
          }, 400);
        }, 600);
      },
      getBannerAdvStatus: function () {
        return Promise.resolve({ stickyAdvIsShowing: read('banner', false), reason: '' });
      },
      showBannerAdv: function () {
        write('banner', true);
        return Promise.resolve();
      },
      hideBannerAdv: function () {
        write('banner', false);
        return Promise.resolve();
      }
    },
    getPlayer: function () {
      return Promise.resolve(player);
    },
    leaderboards: {
      setScore: function (name, score) {
        var stored = read('lb:' + name, []);
        stored = stored.filter(function (entry) {
          return !entry.player || entry.player.uniqueID !== 'dev-player';
        });
        stored.push({
          score: Math.round(score),
          player: { uniqueID: 'dev-player', publicName: 'Dev Courier' }
        });
        write('lb:' + name, stored);
        return Promise.resolve();
      },
      getPlayerEntry: function (name) {
        var own = leaderboardEntries(name).filter(function (entry) {
          return entry.player && entry.player.uniqueID === 'dev-player';
        });
        return Promise.resolve(own.length ? { entries: own, userRank: own[0].rank } : null);
      },
      getEntries: function (name, opts) {
        var all = leaderboardEntries(name);
        var own = all.filter(function (entry) {
          return entry.player && entry.player.uniqueID === 'dev-player';
        });
        var quantityTop = (opts && opts.quantityTop) || 10;
        var entries = all.slice(0, quantityTop);
        return Promise.resolve({
          entries: entries,
          userRank: own.length ? own[0].rank : undefined
        });
      }
    },
    getStorage: function () {
      return Promise.resolve(window.localStorage);
    },
    getPayments: function () {
      return Promise.reject(new Error('[ysdk-mock] payments are not configured'));
    },
    isAvailableMethod: function () {
      return Promise.resolve(true);
    },
    serverTime: function () {
      return Promise.resolve(Date.now());
    },
    auth: {
      openAuthDialog: function () {
        write('auth', true);
        return Promise.resolve();
      }
    },
    on: function (name, cb) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(cb);
    },
    off: function (name, cb) {
      var arr = listeners[name] || [];
      var i = arr.indexOf(cb);
      if (i >= 0) arr.splice(i, 1);
    }
  };

  window.YaGames = {
    init: function () {
      return Promise.resolve(sdk);
    }
  };
  window.__SDK_MOCK = true;

  // Handy for manual lifecycle testing from the console.
  window.__mock = {
    pause: function () {
      emit('game_api_pause');
    },
    resume: function () {
      emit('game_api_resume');
    },
    setAds: function (mode) {
      adsMode = mode;
    }
  };
})();
