// 設定画面
// 保存場所は「ダウンロード › TabSnap」（初期設定）か、Finder / エクスプローラーで選んだフォルダのどちらか。
const DEFAULTS = { buttonMode: "menu", saveMode: "downloads", clipboard: true, file: true };
const $ = (id) => document.getElementById(id);
const t = (k) => chrome.i18n.getMessage(k);
document.title = t("optTitle");

function setRadio(name, value, fallback) {
  (document.querySelector(`input[name=${name}][value="${value}"]`) ||
   document.querySelector(`input[name=${name}][value="${fallback}"]`)).checked = true;
}

let current = { ...DEFAULTS };

function flashSaved() {
  $("saved").textContent = t("optSaved");
  setTimeout(() => ($("saved").textContent = ""), 1200);
}

function store(patch) {
  current = { ...current, ...patch };
  // どちらもOFFだと何も保存されないので、ファイル保存は残す
  if (!current.clipboard && !current.file) { current.file = true; $("file").checked = true; }
  chrome.storage.sync.set(current, flashSaved);
  render();
}

async function render() {
  $("place").classList.toggle("off", !current.file);
  const dir = current.saveMode === "folder" ? await folderGet().catch(() => null) : null;
  if (dir) {
    $("placeName").textContent = dir.name;
    $("reset").hidden = false;
    $("permWarn").hidden = (await folderPermission(dir)) === "granted";
  } else {
    $("placeName").textContent = t("optDownloadsPlace");
    $("reset").hidden = true;
    $("permWarn").hidden = true;
  }
}

chrome.storage.sync.get(DEFAULTS, (s) => {
  current = { ...DEFAULTS, ...s };
  setRadio("buttonMode", current.buttonMode, "menu");
  $("clipboard").checked = current.clipboard;
  $("file").checked = current.file;
  render();
});

document.querySelectorAll("input[name=buttonMode]").forEach((el) =>
  el.addEventListener("change", () => store({ buttonMode: el.value })));
$("clipboard").addEventListener("change", () => store({ clipboard: $("clipboard").checked }));
$("file").addEventListener("change", () => store({ file: $("file").checked }));

// 「場所を変える…」→ Finder / エクスプローラーでフォルダを選ぶ
$("pick").addEventListener("click", async () => {
  try {
    const dir = await window.showDirectoryPicker({ id: "tabsnap", mode: "readwrite", startIn: "desktop" });
    await folderSet(dir);
    store({ saveMode: "folder" });
  } catch (e) {
    if (e.name !== "AbortError") alert(t("optFolderPickError"));
  }
});

// 「ダウンロードに戻す」
$("reset").addEventListener("click", async () => {
  await folderSet(null);
  store({ saveMode: "downloads" });
});

$("regrant").addEventListener("click", async () => {
  await folderRequestPermission(await folderGet());
  render();
});
