export const HISTORY_ROWS_SCRIPT = `(() => {
  const rows = [...document.querySelectorAll('ytmusic-responsive-list-item-renderer')];
  return rows.map(row => {
    const data = row.data || {};
    const columns = data.flexColumns || [];
    const first = columns[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
    const second = columns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
    const title = first.map(run => run.text || '').join('').trim();
    const artistRun = second.find(run => run.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));
    const artist = artistRun?.text || '';
    const href = row.querySelector('a[href*="watch?v="]')?.href;
    const id = data.playlistItemData?.videoId || (href ? new URL(href).searchParams.get('v') : '');
    const img = row.querySelector('img')?.src || '';
    return {id, title, artist, artworkUrl: img, durationSec: 0, source: 'ytmusic'};
  }).filter(row => row.id && row.title && row.artist);
})()`;
