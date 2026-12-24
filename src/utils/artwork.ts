/**
 * Shared artwork URL upgrader.
 *
 * NewPipe/YouTube search results only expose small thumbnails (mq/hqdefault),
 * which look blurry once stretched across cards or the full-screen player.
 * YouTube stores a 1280x720 `maxresdefault.jpg` for most videos under the same
 * id. Deezer's CDN and Google avatars also accept a size token, so we request
 * the largest variant there too.
 *
 * Callers that render through `ArtworkImage` automatically fall back to the
 * original URL when the HD variant does not exist (YouTube answers 404 for
 * old videos without a maxres thumbnail).
 */
const YT_VIDEO_PATH = /\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})\//;

export function hdArtworkUrl(url?: string | null): string | undefined {
  if (!url) return undefined;

  const video = url.match(YT_VIDEO_PATH);
  if (video) {
    // Signed `hqdefault.jpg?sqp=...` URLs only validate for that exact path,
    // so request the unsigned HD path.
    return `https://i.ytimg.com/vi/${video[1]}/maxresdefault.jpg`;
  }

  // Channel/artist avatars & YouTube Music covers hosted by Google use size tokens.
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    let upgraded = url;
    if (/=s\d+/.test(upgraded)) upgraded = upgraded.replace(/=s\d+/, '=s1440');
    if (/=w\d+-h\d+/.test(upgraded)) upgraded = upgraded.replace(/=w\d+-h\d+/, '=w1440-h1440');
    if (/-l\d+/.test(upgraded)) upgraded = upgraded.replace(/-l\d+/, '-l100');
    return upgraded;
  }

  // Deezer's CDN lets you request any square size from the same asset.
  if (url.includes('cdn-images.dzcdn.net')) {
    return url.replace(/\/\d+x\d+\//, '/1000x1000/');
  }

  return url;
}
