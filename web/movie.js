import { rate, windFrom, tempText, speedText, unit } from "./meteogram.js";

// Compose from the same model readings as the interactive chart. Canvas text
// stays legible regardless of browser zoom or the width of the phone screen.
export function movie(canvas, scene, rows, labels, caption, credits) {
  const W = 1440,
    H = 900;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false });
  const text = (
    value,
    x,
    y,
    size = 18,
    color = "#e9f7ff",
    align = "center",
    weight = 500,
    width = W,
  ) => {
    ctx.font = weight + " " + size + "px system-ui";
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  };
  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const left = 150,
    dx = (W - left - 12) / rows.length,
    x = (i) => left + dx * (i + 0.5);
  const temps = rows.map((r) => r[0]),
    min = Math.min(...temps),
    span = Math.max(1, Math.max(...temps) - min);
  const ty = (i) => 731 - ((temps[i] - min) / span) * 24;
  const max = Math.max(
    0.5,
    ...rows.flatMap((r) => r.slice(3).map((n) => n || 0)),
  );
  const png = document.createElement("canvas");
  png.width = W;
  png.height = H;
  rect(0, 0, W, H, "#0b1924");
  text(scene.place, 24, 35, 27, "#fff", "left", 700, 530);
  text(
    "ICON-CH1   ·   " + scene.run.slice(0, 13).replace("T", " ") + " UTC run",
    575,
    34,
    19,
    "#b0c9d9",
    "left",
  );
  text(caption, 24, 65, 17, "#b8d7ea", "left", 500, 1160);
  text("Local time", 20, 674, 17, "#bbd6e4", "left");
  text("Temp " + unit("°C"), 20, 706, 17, "#ffcf93", "left");
  text("Wind " + unit("m/s"), 20, 756, 17, "#bde9fa", "left");
  text("From", 20, 780, 16, "#a7c9df", "left");
  text("Rain " + unit("mm/h"), 20, 830, 17, "#67e4d5", "left");
  text("Snow " + unit("mm/h"), 20, 854, 17, "#c6e6ff", "left");
  ctx.strokeStyle = "#ffc47d";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  rows.forEach((_, i) => ctx.lineTo(x(i), ty(i)));
  ctx.stroke();
  rows.forEach(([t, u, v, r, s], i) => {
    const cx = x(i),
      wind = windFrom(u, v);
    text(labels[i], cx, 674, 18, "#fff", "center", 650);
    text(tempText(t), cx, ty(i) - 7, 17, "#ffcf93");
    text(speedText(wind.speed), cx - 9, 756, 18);
    if (wind.speed >= 0.5) {
      ctx.save();
      ctx.translate(cx + 16, 750);
      ctx.rotate(((wind.degrees + 180) * Math.PI) / 180);
      text("↑", 0, 7, 22, "#8de6fe");
      ctx.restore();
    }
    text(wind.direction, cx, 780, 16, "#b4d3e6");
    for (const [j, n, color] of [
      [0, r, "#67e4d5"],
      [1, s, "#c6e6ff"],
    ]) {
      if (n > 0) rect(cx - 15 + 16 * j, 810, 14, (-24 * n) / max, color);
      text(rate(n), cx, 830 + j * 24, 17, color);
    }
  });
  text(credits, 20, 886, 15, "#a4bfce", "left", 450, W - 40);
  png.getContext("2d").drawImage(canvas, 0, 0);
  return (view, flakes, index, clock) => {
    ctx.drawImage(png, 0, 0);
    ctx.drawImage(view, 0, 80, W, 560);
    if (!flakes.hidden) ctx.drawImage(flakes, 0, 80, W, 560);
    text(clock, W - 22, 43, 29, "#fff", "right", 700);
    rect(left, 640, dx * (index + 0.5), 4, "#90dcff");
    rect(x(index) - dx / 2, 645, dx, 218, "#98ddff22");
    rect(x(index) - dx / 2, 645, 2, 218, "#98ddff");
    rect(x(index) + dx / 2 - 2, 645, 2, 218, "#98ddff");
  };
}

export function encoder(canvas) {
  const type = [
    "video/mp4;codecs=avc1.420033",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/mp4",
  ].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw Error("Video recording unavailable. Try Chrome.");
  const chunks = [],
    stream = canvas.captureStream(24);
  const rec = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: 6000000,
  });
  let error;
  rec.onerror = (e) => {
    error = e.error || Error("Recording failed");
  };
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const result = new Promise(
    (resolve) =>
      (rec.onstop = () =>
        resolve(new Blob(chunks, { type: type.split(";")[0] }))),
  );
  rec.start(1000);
  return async () => {
    if (rec.state !== "inactive") rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    const blob = await result;
    if (error || !blob.size) throw error || Error("Video was empty");
    return blob;
  };
}
