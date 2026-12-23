async function go(mode) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let needsPermission = false, dir = null;
  try {
    const s = await chrome.storage.sync.get({ saveMode: "downloads", file: true });
    if (s.file && s.saveMode === "folder") {
      dir = await folderGet();
      needsPermission = !!dir && (await folderPermission(dir)) === "prompt";
    }
  } catch (_) {}
  // 先に撮影を依頼する（許可の確認でポップアップが閉じても撮影は進むように）
  if (tab) chrome.runtime.sendMessage({ type: "tabsnap-capture", mode, tabId: tab.id, waitPermission: needsPermission });
  // 保存先フォルダの書き込み許可が切れていたら、このクリックをきっかけに取り直す
  if (needsPermission) await folderRequestPermission(dir);
  window.close();
}
document.getElementById("visible").addEventListener("click", () => go("visible"));
document.getElementById("full").addEventListener("click", () => go("full"));
document.getElementById("area").addEventListener("click", () => go("area"));
document.getElementById("opts").addEventListener("click", (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); window.close(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "1") go("visible");
  if (e.key === "2") go("full");
  if (e.key === "3") go("area");
});
