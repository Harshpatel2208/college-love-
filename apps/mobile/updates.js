import config from './app.json';

const repository = 'Harshpatel2208/college-love-';
export const androidVersion = config.expo.version;

export async function checkAndroidUpdate() {
  const response = await fetch('https://api.github.com/repos/' + repository + '/releases?per_page=30', {
    headers: {Accept: 'application/vnd.github+json'},
  });
  if (!response.ok) throw new Error('Could not check GitHub for updates. Try again later.');
  const releases = await response.json();
  let newest = null;
  for (const release of releases) {
    const tag = /^android-v([1-9][0-9]*)$/.exec(release.tag_name);
    if (!tag || release.draft || release.prerelease) continue;
    const code = Number(tag[1]);
    if (!Number.isSafeInteger(code) || code <= (newest?.code ?? config.expo.android.versionCode)) continue;
    const apk = release.assets.find(asset => asset.name === 'Campus-Love-android.apk');
    if (apk?.browser_download_url !== 'https://github.com/' + repository + '/releases/download/' + release.tag_name + '/Campus-Love-android.apk') continue;
    newest = {code, url: apk.browser_download_url};
  }
  return newest;
}
