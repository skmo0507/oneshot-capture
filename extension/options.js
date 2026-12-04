const DEFAULTS = { buttonMode: "menu", folder: "TabSnap", clipboard: true, file: true };
const $ = (id) => document.getElementById(id);
document.title = chrome.i18n.getMessage("optTitle");

chrome.storage.sync.get(DEFAULTS, (s) => {
  const radio = document.querySelector(`input[name=buttonMode][value="${s.buttonMode}"]`) ||
                document.querySelector('input[name=buttonMode][value="menu"]');
  radio.checked = true;
  $("clipboard").checked = s.clipboard;
  $("file").checked = s.file;
  $("folder").value = s.folder;
});

function save() {
  const s = {
    buttonMode: document.querySelector("input[name=buttonMode]:checked").value,
    clipboard: $("clipboard").checked,
    file: $("file").checked,
    folder: $("folder").value.trim()
  };
  // どちらもOFFだと何も保存されないので、ファイル保存は残す
  if (!s.clipboard && !s.file) { s.file = true; $("file").checked = true; }
  chrome.storage.sync.set(s, () => {
    $("saved").textContent = chrome.i18n.getMessage("optSaved");
    setTimeout(() => ($("saved").textContent = ""), 1200);
  });
}
document.addEventListener("change", save);
$("folder").addEventListener("input", save);
