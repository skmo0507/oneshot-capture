async function go(mode) {
  if (go.busy) return; // 2回押し防止
  go.busy = true;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let needsPermission = false, dir = null;
  try {
    const s = await chrome.storage.sync.get({ saveMode: "downloads", file: true });
    if (s.file && s.saveMode === "folder") {
      dir = await folderGet();
      needsPermission = !!dir && (await folderPermission(dir)) === "prompt";
    }
  } catch (_) {}
  // 撮影を依頼し、裏側から「受け取りました」が返るまで待つ（待たずに閉じると依頼が消えることがある）
  if (tab) {
    try {
      await chrome.runtime.sendMessage({ type: "tabsnap-capture", mode, tabId: tab.id, waitPermission: needsPermission });
    } catch (_) {}
  }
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
