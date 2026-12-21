// Collect media URLs from the currently open highlight/story viewer.
function collectMedia() {
  const out = new Set();
  const isCdn = (u) => /cdninstagram\.com|fbcdn\.net/.test(u || "");

  document.querySelectorAll("video").forEach((v) => {
    const u = v.currentSrc || v.src;
    if (isCdn(u)) out.add(u);
    v.querySelectorAll("source").forEach((s) => {
      if (isCdn(s.src)) out.add(s.src);
    });
  });

  document.querySelectorAll("img").forEach((img) => {
    const u = img.currentSrc || img.src;
    // Skip tiny avatars/icons
    if (isCdn(u) && (img.naturalWidth > 200 || img.naturalHeight > 200)) out.add(u);
  });

  return [...out];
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

async function downloadAll() {
  const urls = collectMedia();
  let ok = 0, i = 0;

  for (const url of urls) {
    i++;
    try {
      // CDN URLs are signed; no cookies needed. CORS is usually open (*).
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const mime = res.headers.get("content-type") || "application/octet-stream";
      const ext = mime.includes("video") ? "mp4"
               : mime.includes("png")  ? "png"
               : mime.includes("webp") ? "webp"
               : "jpg";
      saveBlob(buf, `highlight_${String(i).padStart(2, "0")}.${ext}`, mime);
      ok++;
      await new Promise((r) => setTimeout(r, 300)); // be gentle
    } catch (e) {
      console.warn("[ig-hl] failed:", url, e);
    }
  }
  return { message: `Downloaded ${ok}/${urls.length} file(s)` };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "DOWNLOAD_ALL") {
    downloadAll().then(sendResponse);
    return true; // keep channel open for async response
  }
});