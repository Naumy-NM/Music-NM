/* MUSIC NM — penghalang ringan untuk menu konteks dan pintasan inspeksi umum.
   Ini hanya penghambat kasual, bukan mekanisme keamanan atau anti-clone.
   Menu konteks tetap diizinkan pada elemen input/editable agar salin-tempel tetap nyaman. */
(() => {
  "use strict";

  const editableSelector = [
    "input",
    "textarea",
    "select",
    '[contenteditable="true"]',
    '[role="textbox"]',
    "[data-allow-context-menu]"
  ].join(",");

  function isEditableTarget(target) {
    return target instanceof Element && Boolean(target.closest(editableSelector));
  }

  document.addEventListener("contextmenu", (event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  document.addEventListener("keydown", (event) => {
    const key = String(event.key || "").toLowerCase();
    const controlOrCommand = event.ctrlKey || event.metaKey;

    const isF12 = key === "f12";
    const isCtrlShiftDevtools = controlOrCommand && event.shiftKey && ["i", "j", "c"].includes(key);
    const isViewSource = controlOrCommand && key === "u";
    const isMacOptionDevtools = event.metaKey && event.altKey && ["i", "j", "c"].includes(key);

    if (isF12 || isCtrlShiftDevtools || isViewSource || isMacOptionDevtools) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === "function") {
        event.stopImmediatePropagation();
      }
    }
  }, true);
})();
