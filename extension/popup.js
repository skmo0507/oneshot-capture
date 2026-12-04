async function go(mode) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.runtime.sendMessage({ type: "tabsnap-capture", mode, tabId: tab.id });
  window.close();
}
document.getElementById("visible").addEventListener("click", () => go("visible"));
document.getElementById("full").addEventListener("click", () => go("full"));
document.getElementById("opts").addEventListener("click", (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); window.close(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "1") go("visible");
  if (e.key === "2") go("full");
});
