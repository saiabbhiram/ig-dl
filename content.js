function isCdn(u) {
  return typeof u === "string" &&
    /cdninstagram\.com|fbcdn\.net/.test(u) &&
    !/\.(js|css|woff2?|map)(\?|$)/i.test(u);
}

// Dedupe signed URLs that point to the same media file.
function mediaKey(u) {
  try {
    const x = new URL(u);
    return x.host + x.pathname;
  } catch {
    return u;
  }
}

function collectMedia() {
  const seen = new Map(); // key -> url
  const add = (u) => {
    if (!isCdn(u)) return;
    const clean = u.split("#")[0].replace(/\\u0026/g, "&").replace(/\\\//g, "/");
    seen.set(mediaKey(clean), clean);
  };

  // 1) <video> / <img> elements currently in the DOM
  document.querySelectorAll("video").forEach((v) => {
    add(v.currentSrc);
    add(v.src);
    v.querySelectorAll("source").forEach((s) => add(s.src));
    if (v.poster) add(v.poster);
  });
  document.querySelectorAll("img").forEach((img) => {
    if (img.naturalWidth > 200 || img.naturalHeight > 200) {
      add(img.currentSrc || img.src);
    }
  });

  // 2) Resource timing — catches mp4 fetched via MSE / XHR even when
  //    <video src> is a blob: URL.
  try {
    performance.getEntriesByType("resource").forEach((e) => {
      const n = e.name;
      if (/\.mp4(\?|$)/i.test(n) || /video/i.test(e.initiatorType)) add(n);
      if (/\.(jpe?g|png|webp)(\?|$)/i.test(n)) add(n);
    });
  } catch (e) {
    console.warn("[ig-hl] perf scan failed", e);
  }

  // 3) Inline JSON/script blobs on the page that contain CDN URLs
  try {
    const html = document.documentElement.innerHTML;
    const re = /https:\/\/[^"'\s\\]+?(?:cdninstagram\.com|fbcdn\.net)[^"'\s\\]+/g;
    let m;
    while ((m = re.exec(html))) add(m[0]);
  } catch (e) {
    console.warn("[ig-hl] html scan failed", e);
  }

  return [...seen.values()];
}

function saveBlob(buf, filename, mime) {
  const blob = new Blob([buf], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function extFor(mime, url) {
  if (/video\/mp4/i.test(mime) || /\.mp4(\?|$)/i.test(url)) return "mp4";
  if (/video\/webm/i.test(mime)) return "webm";
  if (/image\/png/i.test(mime)) return "png";
  if (/image\/webp/i.test(mime)) return "webp";
  return "jpg";
}

async function downloadAll() {
  const urls = collectMedia();
  console.log("[ig-hl] found", urls.length, "media URLs", urls);

  let ok = 0, i = 0, videos = 0, photos = 0;
  for (const url of urls) {
    i++;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const mime = res.headers.get("content-type") || "";
      const ext = extFor(mime, url);
      const buf = await res.arrayBuffer();
      saveBlob(buf, `highlight_${String(i).padStart(2, "0")}.${ext}`, mime || "application/octet-stream");
      if (ext === "mp4" || ext === "webm") videos++; else photos++;
      ok++;
      await new Promise((r) => setTimeout(r, 300));
    } catch (e) {
      console.warn("[ig-hl] failed:", url, e);
    }
  }
  return { message: `Saved ${ok}/${urls.length} (${videos} video, ${photos} photo)` };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "DOWNLOAD_ALL") {
    downloadAll().then(sendResponse);
    return true;
  }
  if (msg?.type === "LIST_MEDIA") {
    sendResponse({ urls: collectMedia() });
    return false;
  }
});