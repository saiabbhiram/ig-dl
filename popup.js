document.getElementById("go").addEventListener("click", async () => {
  const status = document.getElementById("status");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.url?.includes("instagram.com")) {
    status.textContent = "Open an Instagram highlight first.";
    return;
  }

  status.textContent = "Working…";
  chrome.tabs.sendMessage(tab.id, { type: "DOWNLOAD_ALL" }, (resp) => {
    status.textContent = resp?.message || "Done";
  });
});