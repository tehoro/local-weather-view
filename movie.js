import {todayRange} from "./timeline.mjs?v=02e4cccb603b";
import { weatherText, hasSnowRate } from "./meteogram.js?v=02e4cccb603b";

// Freeze the viewport ratio before opening the recording dialog. Codecs
// generally need even dimensions. Keep the GPU budget similar on rotation.
export function movieSize(width, height) {
  const scale = Math.min(
    1920 / Math.max(width, height),
    1440 / Math.sqrt(width * height),
  );
  const even = (n) => Math.max(2, 2 * Math.round((n * scale) / 2));
  return [even(width), even(height)];
}

export function movie(canvas, scene, rows, camera, credits, still = false) {
  const W = canvas.width,
    H = canvas.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  const portrait = H > W * 1.1;
  const coordinates = scene.coordinates !== scene.place ? scene.coordinates : "";
  const u = (still ? 0.8 : 1) * Math.min(W / (portrait ? 405 : 720), H / 380);
  // Keep video captions inside the central 90% even on wide or tall
  // screens. Allow for ascenders above and descenders below the baselines.
  const inset = still ? 0 : H * 0.05;
  const pad = still ? 18 * u : W * 0.05,
    right = W - pad;
  const model = scene.model==="amps" ? "AMPS · 890 m" : scene.model === "hrrr" ? "HRRR · 3 km" : scene.km ? "WRF " + scene.km + " km" : ["icon-nz", "icon-au"].includes(scene.model) ? "ICON · 13 km" : scene.model === "icon-eu" ? "ICON-EU" : "ICON-CH1";
  const run = scene.run.slice(0, 13).replace("T", " ") + " UTC";
  const date = new Intl.DateTimeFormat(scene.km || scene.model === "icon-nz" ? "en-NZ" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: scene.zone,
  });
  const showSnow = hasSnowRate(rows);
  const readings = rows.map((row) => row && weatherText(row));
  function font(size, weight) {
    ctx.font = weight + " " + size * u + "px system-ui, sans-serif";
  }
  function text(
    value,
    x,
    y,
    size,
    weight = 500,
    color = "#fff",
    align = "left",
    width = W - 2 * pad,
  ) {
    font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  }
  // Wrap credits on narrow screens instead of shrinking them to a single line.
  font(9, 450);
  const lines = [""];
  for (const word of credits.split(/\s+/)) {
    const s = (lines.at(-1) + " " + word).trim();
    if (ctx.measureText(s).width > W - 2 * pad) lines.push(word);
    else lines[lines.length - 1] = s;
  }
  function shade(y, h) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#051422df");
    g.addColorStop(1, "#05142200");
    return g;
  }
  const baseline = H - inset - ((still ? 12 : 4) + lines.length * 12) * u;
  // Keep the title legible without a visible line across a smooth sky.
  // Ease the opacity to zero over a longer distance below the lettering.
  const top = ctx.createLinearGradient(0, inset, 0, inset + (portrait ? 144 : 120) * u);
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const opacity = 0.46 * (1 - t * t * (3 - 2 * t));
    top.addColorStop(t, `rgba(5,20,34,${opacity})`);
  }
  const bottom = shade(H, baseline - H - (portrait ? 116 : 76) * u);
  return (view, flakes, index, when, clock) => {
    if (view instanceof ImageData) ctx.putImageData(view, 0, 0);
    else ctx.drawImage(view, 0, 0, W, H);
    if (flakes && !flakes.hidden) ctx.drawImage(flakes, 0, 0, W, H);
    if (still) {
      const data = readings[index];
      const info = scene.global ? "Global · Sun and shadows" : model + " forecast · " + run + " run";
      const weather = data && [data.temp, data.wind, "Rain " + data.rain, ...(showSnow ? ["Snow " + data.snow] : [])].join("   ·   ");
      const title = scene.place + "   ·   " + clock + "   ·   " + date.format(when);
      const labels = portrait ? [title, camera, info, weather].filter(Boolean) : [title, info];
      const start = baseline - (labels.length - 1) * 18 * u;
      ctx.fillStyle = shade(H, start - H - 50 * u);
      ctx.fillRect(0, 0, W, H);
      ctx.shadowColor = "#0009";
      ctx.shadowBlur = 2 * u;
      labels.forEach((label,i) => text(label, pad, start+i*18*u, i ? 12 : 15, i ? 500 : 660,
        "#f5fbff", "left", portrait ? W-2*pad : W*.49-pad));
      if (!portrait) {
        text(camera, right, start, 13, 600, "#fff", "right", W*.49-pad);
        if (weather) text(weather, right, baseline, 12, 500, "#e2eff9", "right", W*.49-pad);
      }
    } else {
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = bottom;
      ctx.fillRect(0, 0, W, H);
      ctx.shadowColor = "#000d";
      ctx.shadowBlur = 2 * u;
      text(
        scene.place,
        pad,
        inset + 22 * u,
        21,
        720,
        "#fff",
        "left",
        portrait ? W - 2 * pad : W * 0.57,
      );
      text(
        scene.global ? "Global · Sun and shadows" : model + " forecast  ·  " + run + " run",
        pad,
        inset + 41 * u,
        11,
        520,
        "#e2eff9",
        "left",
        portrait ? W - 2 * pad : W * 0.57,
      );
      if (coordinates) {
        text(coordinates, portrait ? pad : right, inset + (portrait ? 79 : 41) * u,
          12, 600, "#fff", portrait ? "left" : "right",
          portrait ? W - 2 * pad : W * 0.31);
      }
      text(
        camera,
        portrait ? pad : right,
        inset + (portrait ? 60 : 21) * u,
        11,
        540,
        "#e2eff9",
        portrait ? "left" : "right",
        portrait ? W - 2 * pad : W * 0.31,
      );
      ctx.shadowColor = "#000a";
      const data = readings[index];
      const y = baseline - (portrait ? 46 : 24) * u;
      const timeWidth = portrait ? W - 2 * pad : W * 0.26;
      text(clock, pad, y, 21, 720, "#fff", "left", timeWidth);
      text(date.format(when), pad, y + 17 * u, 12, 520, "#d8e9f5", "left", timeWidth);
      if (data) {
        const parts = [
          data.temp,
          data.wind,
          "Rain " + data.rain,
          ...(showSnow ? ["Snow " + data.snow] : []),
        ];
        const colors = ["#ffd29a", "#adf1ff", "#8df1da", "#d3eaff"];
        const widths = portrait
          ? [0.16, 0.25, 0.29, 0.3]
          : [0.17, 0.24, 0.29, 0.3];
        let x = portrait ? pad : W * 0.32;
        const space = right - x;
        parts.forEach((s, i) => {
          const width = space * widths[i];
          text(
            s,
            x,
            portrait ? baseline - 5 * u : y + 9 * u,
            portrait ? 12 : 14,
            630,
            colors[i],
            "left",
            width - 4 * u,
          );
          x += width;
        });
      }
    }
    lines.forEach((s, i) =>
      text(s, pad, baseline + (i + 1) * 12 * u, 9, 450, "#d0dfeb"),
    );
    ctx.shadowBlur = 0;
  };
}
// Use a fixed forecast clock, independent of GPU speed and network stalls.
export const fps = 30;
export async function videoConfig(width, height) {
  if (!globalThis.VideoEncoder || !globalThis.VideoFrame) return null;
  for (const codec of ["avc1.42E02A", "avc1.42002A", "avc1.42E028"]) {
    const config = {
      codec,
      width,
      height,
      bitrate: 12000000,
      framerate: fps,
      latencyMode: "quality",
      avc: { format: "avc" },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported)
        return config;
    } catch {}
  }
  return null;
}

export async function fixedEncoder(canvas, count) {
  const { width, height } = canvas;
  const config = await videoConfig(width, height);
  if (!config)
    throw Error("30 fps unavailable for this size. Try Quick recording.");
  const { Output, Mp4OutputFormat, StreamTarget, EncodedVideoPacketSource, EncodedPacket } =
    await import("./mediabunny.mjs?v=02e4cccb603b");
  // Keep encoded media in Blob chunks. The muxer updates the MP4 header
  // after the last sample, without a second full-size JS buffer.
  let file = new Blob([], { type: "video/mp4" });
  const writable = new WritableStream({
    write({ data, position: pos }) {
      const gap =
        pos > file.size ? new Uint8Array(pos - file.size) : new Uint8Array();
      file = new Blob(
        [file.slice(0, pos), gap, data, file.slice(pos + data.length)],
        { type: "video/mp4" },
      );
    },
  });
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(writable, { chunked: true, chunkSize: 2 ** 21 }),
  });
  const video = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  // The encoder calls output() synchronously; add packets to the muxer in order.
  let muxing = Promise.resolve();
  let error,
    written = 0;
  const stamp = (n) => Math.round((n * 1e6) / fps);
  const codec = new VideoEncoder({
    output(chunk, meta) {
      try {
        if (Math.abs(chunk.timestamp - stamp(written)) > 1)
          throw Error("The encoder skipped a frame. Try Quick recording.");
        const packet = EncodedPacket.fromEncodedChunk(chunk);
        muxing = muxing.then(() => video.add(packet, meta));
        written++;
      } catch (e) {
        error ??= e;
      }
    },
    error(e) {
      error = e;
    },
  });
  codec.configure(config);
  return {
    async add(index, check) {
      while (codec.encodeQueueSize > 5 && !error) {
        check();
        await new Promise((r) => setTimeout(r, 8));
      }
      if (error) throw error;
      await muxing;
      const frame = new VideoFrame(canvas, {
        timestamp: stamp(index),
        duration: stamp(index + 1) - stamp(index),
      });
      try {
        codec.encode(frame, { keyFrame: index % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
    },
    async finish() {
      await codec.flush();
      if (error) throw error;
      await muxing;
      if (written !== count)
        throw Error("Incomplete MP4. Try Quick recording.");
      await output.finalize();
      return file;
    },
    close() {
      if (codec.state !== "closed") codec.close();
      if (output.state === "started") output.cancel().catch(() => {});
    },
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
  const finish = async () => {
    if (rec.state !== "inactive") rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    const blob = await result;
    if (error || !blob.size) throw error || Error("Video was empty");
    return blob;
  };
  finish.pause = () => rec.pause();
  finish.resume = () => rec.resume();
  return finish;
}

// All controls store elapsed minutes, so a clock change cannot reorder times.
export function chooseRange(
  dialog,
  origin,
  interval,
  end,
  current,
  smooth,
  seconds,
  label,
  supportsFixed,
) {
  const form = dialog.querySelector("#clip");
  const start = form.elements.start,
    stop = form.elements.stop;
  const submit = form.querySelector("#startMovie"),
    info = dialog.querySelector("#movieNote");
  // Start with the viewer speed, but allow a different pace for just this clip.
  let speed = form.querySelector("#clipSpeed");
  if (!speed) {
    const row = document.createElement("label");
    row.className = "clipSpeed";
    row.textContent = "Seconds per forecast hour";
    speed = document.getElementById("speed").cloneNode(true);
    speed.id = "clipSpeed";
    row.append(speed);
    form.querySelector(".actions").before(row);
  }
  let quality = form.querySelector("#clipQuality");
  if (!quality) {
    const row = document.createElement("label");
    row.className = "clipSpeed";
    row.textContent = "Quality";
    quality = document.createElement("select");
    quality.id = "clipQuality";
    quality.add(new Option("High · 30 fps MP4", "high"));
    quality.add(new Option("Quick · real time", "quick"));
    row.append(quality);
    form.querySelector(".actions").before(row);
  }
  quality.options[0].disabled = !supportsFixed;
  if (!supportsFixed) quality.value = "quick";
  quality.onchange = update;
  speed.value = String(seconds);
  function readSpeed() {
    const n = Number(speed.value);
    if (Number.isFinite(n) && n > 0) return n;
    speed.value = "3";
    return 3;
  }
  speed.onchange = update;
  const stride = smooth ? 1 : interval;
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: label.zone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  function describe(n) {
    const t = origin + n * 60000;
    return date.format(t) + " · " + label.time(t) + " " + label.zoneAt(t);
  }
  function update() {
    const diff = +stop.value - +start.value;
    const seconds = readSpeed();
    submit.disabled = diff <= 0;
    const duration = Math.max(1, Math.round((diff * seconds) / 60));
    info.textContent =
      diff <= 0
        ? "Choose an end time after the start."
        : "About " +
          (duration >= 60 ? Math.floor(duration / 60) + " min " : "") +
          (duration % 60 ? (duration % 60) + " sec" : "") +
          " · " +
          seconds +
          " s per forecast hour";
    if (diff > 0)
      info.textContent +=
        quality.value === "high"
          ? " · Rendering may take longer than playback."
          : supportsFixed
            ? ""
            : " · 30 fps encoding unavailable.";
  }
  for (const select of [start, stop]) {
    const slider = form.elements[select.name + "Minute"];
    slider.max = end;
    slider.step = stride;
    select.replaceChildren();
    for (let n = 0; n <= end; n += interval)
      select.add(new Option(describe(n), n));
    function set(n) {
      select.querySelector("[data-extra]")?.remove();
      if (n % interval) {
        const option = new Option(describe(n), n);
        option.dataset.extra = "";
        select.add(option, Math.ceil(n / interval));
      }
      select.value = slider.value = n;
      slider.setAttribute("aria-valuetext", select.selectedOptions[0].text);
      update();
    }
    slider.oninput = () => set(slider.valueAsNumber);
    select.onchange = () => set(+select.value);
    form.elements[select.name + "Current"].onclick = () =>
      set(Math.round(current / stride) * stride);
    set(select === start ? 0 : end);
  }
  // Work in forecast minutes so a local day can be 23 or 25 hours.
  function range(a,b){
    for(const [name,n] of [["start",a],["stop",b]]){
      const slider=form.elements[name+"Minute"];
      slider.value=n;
      slider.oninput();
    }
  }
  const six=form.querySelector("#sixMovie"), today=form.querySelector("#dayMovie");
  if(six && today){
    const here=Math.min(end,Math.round(current/stride)*stride);
    six.disabled=here>=end;
    six.onclick=()=>range(here,Math.min(end,here+360));
    const times=todayRange(label.zone,origin,end,stride);
    today.disabled=!times;
    today.onclick=()=>{if(times)range(...times)};
  }
  form.querySelector("#allMovie").onclick = () => {
    start.value = 0;
    stop.value = end;
    start.onchange();
    stop.onchange();
  };
  form.hidden = false;
  dialog.querySelector("#movieStatus").textContent = "Record video";
  dialog.showModal();
  return new Promise((resolve) => {
    function done(value) {
      form.hidden = true;
      dialog.removeEventListener("close", cancel);
      resolve(value);
    }
    function cancel() {
      done(null);
    }
    dialog.addEventListener("close", cancel);
    form.onsubmit = (e) => {
      e.preventDefault();
      update();
      if (!submit.disabled)
        done([
          +start.value,
          +stop.value,
          readSpeed(),
          quality.value === "high",
        ]);
    };
  });
}
