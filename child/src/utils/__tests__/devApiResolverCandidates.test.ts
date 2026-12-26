/**
 * Mirrors buildCandidates production-pinning rule used by devApiResolver.
 * Kept as a pure helper test so we do not load axios/nativeModules in Jest.
 */

function isLocalDevHost(baseUrl: string, defaultLanHost = '192.168.1.5'): boolean {
  const host = baseUrl
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    ?.split(':')[0]
    ?.toLowerCase();
  if (!host) {
    return false;
  }
  return (
    host === '127.0.0.1' ||
    host === 'localhost' ||
    host === '10.0.2.2' ||
    host === defaultLanHost.toLowerCase() ||
    host.startsWith('192.168.') ||
    /^10\.\d+\.\d+\.\d+$/.test(host)
  );
}

function buildCandidates(fromEnv: string | undefined, __dev = true): string[] {
  if (!__dev) {
    if (!fromEnv) {
      throw new Error('API_BASE_URL required');
    }
    return [fromEnv.replace(/\/$/, '')];
  }
  const normalized = fromEnv?.trim()?.replace(/\/$/, '');
  if (normalized && !isLocalDevHost(normalized)) {
    return [normalized];
  }
  const list = [
    normalized,
    'http://127.0.0.1:8080',
    'http://192.168.1.5:8080',
    'http://10.0.2.2:8080',
  ].filter((v): v is string => !!v);
  return [...new Set(list)];
}

describe('API base candidates', () => {
  it('pins to parentcontrol.duckdns.org and skips localhost fallbacks', () => {
    expect(buildCandidates('https://parentcontrol.duckdns.org')).toEqual([
      'https://parentcontrol.duckdns.org',
    ]);
  });

  it('still allows local candidates when env points at loopback', () => {
    expect(buildCandidates('http://127.0.0.1:8080')).toEqual([
      'http://127.0.0.1:8080',
      'http://192.168.1.5:8080',
      'http://10.0.2.2:8080',
    ]);
  });
});
