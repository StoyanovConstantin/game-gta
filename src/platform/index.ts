import { OfflinePlatform } from './offline';
import type { IPlatform } from './types';
import { YandexPlatform } from './ysdk';

export type { IPlatform, KVStorage, PlatformKind } from './types';

/**
 * Tries the real SDK first, falls back to a fully playable offline platform.
 * `?offline=1` forces offline mode for testing.
 */
export async function createPlatform(): Promise<IPlatform> {
  const params = new URLSearchParams(window.location.search);
  const forceOffline = params.get('offline') === '1' || window.__NO_SDK === true;

  if (!forceOffline && window.YaGames) {
    const yandex = new YandexPlatform();
    try {
      await yandex.init();
      console.info('[sunset] platform: yandex');
      return yandex;
    } catch (error) {
      console.warn('[sunset] Yandex SDK init failed, switching to offline mode', error);
      yandex.dispose();
    }
  }

  const offline = new OfflinePlatform();
  await offline.init();
  console.info('[sunset] platform: offline');
  return offline;
}
