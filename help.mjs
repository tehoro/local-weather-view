// Keep the article, search index, pictures and movie off the viewer startup path.
export function attachGuide(trigger) {
  trigger.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const dialog = document.createElement("dialog");
    dialog.id = "guide";
    dialog.setAttribute("aria-label", "Local Weather View user guide");
    const close = document.createElement("button");
    close.textContent = "Close";
    close.autofocus = true;
    close.onclick = () => dialog.close();
    const frame = document.createElement("iframe");
    frame.title = "User guide";
    frame.src = "./guide.html?v=42e963cdd4f3";
    dialog.append(close, frame);
    document.body.append(dialog);
    dialog.onclose = () => { dialog.remove(); trigger.focus({preventScroll:true}); };
    dialog.showModal();
  });
}
const link = document.getElementById("mapGuide");
if (link) {
  attachGuide(link);
  if (new URLSearchParams(location.search).get("guide") === "1") link.click();
}
