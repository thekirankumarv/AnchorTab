const KEY = 'anchortab.watching';

function snapshot() {
  if (!chrome.runtime?.id || location.pathname !== '/watch') return;
  const id = new URLSearchParams(location.search).get('v');
  const video = document.querySelector('#movie_player video');
  const player = document.getElementById('movie_player');
  if (!id || !video || !Number.isFinite(video.duration) || player?.classList.contains('ad-showing')) return;
  const title = document.querySelector('ytd-watch-metadata h1')?.textContent?.trim()
    || document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '');
  const channel = document.querySelector('ytd-watch-metadata ytd-channel-name a')?.textContent?.trim() ?? '';
  const entry = { id, title, channel, time: Math.floor(video.currentTime), duration: Math.floor(video.duration), at: Date.now() };
  chrome.storage.local.get(KEY)
    .then((saved) => chrome.storage.local.set({ [KEY]: [entry, ...(saved[KEY] ?? []).filter((v) => v.id !== id)].slice(0, 30) }))
    .catch(() => {});
}

setInterval(snapshot, 5000);
document.addEventListener('pause', snapshot, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) snapshot(); });
addEventListener('pagehide', snapshot);
