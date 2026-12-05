const DEFAULTS = { buttonMode: "menu", saveMode: "downloads", folder: "TabSnap", clipboard: true, file: true };
const $ = (id) => document.getElementById(id);
const t = (k) => chrome.i18n.getMessage(k);
document.title = t("optTitle");

function radio(name) { return document.querySelector(`input[name=${name}]:checked`)?.value; }
function setRadio(name, value, fallback) {
  (document.querySelector(`input[name=${name}][value="${value}"]`) ||
   document.querySelector(`input[name=${name}][value="${fallback}"]`)).checked = true;
}

function refreshEnabled() {
  $("whereBox").classList.toggle("off", !$("file").checked);
  const mode = radio("saveMode");
  $("folderBox").classList.toggle("off", mode !== "folder");
  $("downloadsBox").classList.toggle("off", mode !== "downloads");
}

async function refreshFolder() {
  const dir = await folderGet().catch(() => null);
  $("folderName").textContent = dir ? t("optSelected") + dir.name : t("optNoFolder");
  const perm = await folderPermission(dir);
  $("permRow").hidden = !dir;
  if (!dir) return;
  if (perm === "granted") {
    $("permMsg").className = "ok"; $("permMsg").textContent = "✓ " + t("optGranted"); $("regrant").hidden = true;
  } else {
    $("permMsg").className = "warn"; $("permMsg").textContent = t("optNeedsGrant"); $("regrant").hidden = false;
  }
}

chrome.storage.sync.get(DEFAULTS, (s) => {
  setRadio("buttonMode", s.buttonMode, "menu");
  setRadio("saveMode", s.saveMode, "downloads");
  $("clipboard").checked = s.clipboard;
  $("file").checked = s.file;
  $("folder").value = s.folder;
  refreshEnabled();
  refreshFolder();
});

function save() {
  const s = {
    buttonMode: radio("buttonMode"),
    saveMode: radio("saveMode"),
    clipboard: $("clipboard").checked,
    file: $("file").checked,
    folder: $("folder").value.trim()
  };
  // どちらもOFFだと何も保存されないので、ファイル保存は残す
  if (!s.clipboard && !s.file) { s.file = true; $("file").checked = true; }
  refreshEnabled();
  chrome.storage.sync.set(s, () => {
    $("saved").textContent = t("optSaved");
    setTimeout(() => ($("saved").textContent = ""), 1200);
  });
}
document.addEventListener("change", save);
$("folder").addEventListener("input", save);

$("pick").addEventListener("click", async () => {
  try {
    const dir = await window.showDirectoryPicker({ id: "tabsnap", mode: "readwrite", startIn: "desktop" });
    await folderSet(dir);
    setRadio("saveMode", "folder", "folder");
    save();
  } catch (e) {
    if (e.name !== "AbortError") alert(t("optFolderPickError"));
  }
  refreshFolder();
});

$("regrant").addEventListener("click", async () => {
  await folderRequestPermission(await folderGet());
  refreshFolder();
});
