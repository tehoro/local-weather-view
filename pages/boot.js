// Embedded in view.html so even a missing startup module has a recovery UI.
(() => {
  const message = document.getElementById("msg");
  const initial = message.textContent;
  function recover(text) {
    const retry = document.createElement("button");
    retry.textContent = "Retry this view";
    retry.onclick = () => location.reload();
    message.replaceChildren(text, retry);
  }
  const slow = setTimeout(() => {
    if (message.textContent === initial)
      recover("Still waiting for the viewer to start. You can wait or retry.");
  }, 18000);
  import("./view.js").catch(() => {
    clearTimeout(slow);
    recover("The viewer files did not load. Check your connection and retry.");
  });
})();
