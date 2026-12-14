// Camera drone. Stick values are centred commands in the aircraft's frame.
// Flight time is wall time and is independent of the forecast clock.
const limits = {
  cine: [5, 2, 24],
  normal: [20, 6, 52],
  explore: [100, 25, 85],
};
const axes = ["right", "forward", "up", "turn"];
const zero = () => ({ right: 0, forward: 0, up: 0, turn: 0 });

export function advance(velocity, input, mode, dt) {
  const [speed, climb, yaw] = limits[mode];
  const length = Math.max(1, Math.hypot(input.right, input.forward));
  const target = {
    right: (speed * input.right) / length,
    forward: (speed * input.forward) / length,
    up: climb * input.up,
    turn: yaw * input.turn,
  };
  // Integrate a first order response analytically, even on a slower GPU.
  const distance = {};
  for (const k of axes) {
    const tau = k === "turn" ? 0.105 : target[k] === 0 ? 0.16 : 0.31;
    const v = velocity[k];
    const delta = (target[k] - v) * -Math.expm1(-dt / tau);
    velocity[k] = target[k] === 0 && Math.abs(v + delta) < 0.01 ? 0 : v + delta;
    distance[k] = target[k] * dt - delta * tau;
  }
  return distance;
}

export function deflection(x, y) {
  const r = Math.hypot(x, y);
  if (r < 0.07) return [0, 0];
  const strength = Math.pow((Math.min(1, r) - 0.07) / 0.93, 1.5);
  return [(strength * x) / r, (strength * y) / r];
}

export function pilotControls({
  move,
  tilt,
  exit,
  home,
  feedback,
  blocked,
  formatSpeed,
}) {
  const $ = (id) => document.getElementById(id);
  const panel = document.createElement("div");
  panel.id = "pilot";
  panel.hidden = true;
  panel.innerHTML = `
 <div class="flightBar" role="group" aria-label="Flight controls">
 <select id="pace" aria-label="Flight speed" title="Maximum horizontal speed">
 <option value="cine">Cine · 5 m/s</option><option value="normal" selected>Normal · 20 m/s</option><option value="explore">Explore · 100 m/s</option></select>
 <select id="hold" aria-label="Altitude mode" title="Altitude mode">
 <option value="msl">Hold MSL</option><option value="agl">Follow terrain</option></select>
 <button id="cruise" aria-pressed="false" title="Keep moving at your current speed (C)">Cruise</button>
 <button id="brake" title="Brake and hover (Space)" aria-label="Brake and hover"><svg viewBox="0 0 24 24"><path d="M8 6v12M16 6v12"/></svg></button>
 <button id="pilotHome" title="Back to starting view (Home)" aria-label="Back to starting view"><svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8M6 9v11h12V9M10 20v-6h4v6"/></svg></button>
 </div>
 <div class="instruments"><span id="flightSpeed"></span><span id="flightHint"></span></div>
 <label class="tiltLever"><span id="tiltValue"></span><input type="range" id="tilt" min="-89" max="77" step="1" aria-label="Camera tilt in degrees"></label>
 ${["left", "right"].map((side) => `<div class="stick" id="${side}Stick" aria-label="${side === "left" ? "Climb, descend and turn" : "Forward, back and sideways"}"><i></i><span>${side === "left" ? "Lift · Turn" : "Move"}</span></div>`).join("")}`;
  $("view").parentElement.append(panel);
  const smallScreen = matchMedia("(max-width: 600px)");
  const options = [...panel.querySelectorAll("option")];
  const labels = options.map((o) => o.text);
  function fitLabels() {
    options.forEach((o, i) => {
      o.text = smallScreen.matches
        ? o.value === "agl"
          ? "Hold AGL"
          : labels[i].split(" · ")[0]
        : labels[i];
    });
  }
  fitLabels();
  smallScreen.addEventListener("change", fitLabels);
  const keys = new Set(),
    sticks = [],
    velocity = zero(),
    codes = [
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "KeyQ",
      "KeyE",
      "KeyR",
      "KeyF",
      "KeyC",
      "Space",
      "Home",
      "Escape",
      "ShiftLeft",
      "ShiftRight",
    ];
  let handle = 0,
    last = 0,
    cruise = null,
    lastTravel = null;
  const open = () => !panel.hidden;
  const button = $("cruise");
  const cruising = (value) => {
    cruise = value;
    button.setAttribute("aria-pressed", String(!!value));
  };
  const display = () => {
    const v = Math.hypot(velocity.forward, velocity.right);
    const text =
      v < 0.05
        ? Math.abs(velocity.up) < 0.05
          ? "Hover"
          : velocity.up > 0
            ? "Climbing"
            : "Descending"
        : formatSpeed(v);
    if ($("flightSpeed").textContent !== text)
      $("flightSpeed").textContent = text;
  };
  function brake() {
    cancelAnimationFrame(handle);
    handle = 0;
    last = 0;
    cruising(null);
    lastTravel = null;
    keys.clear();
    sticks.forEach((s) => s.release());
    Object.assign(velocity, zero());
    display();
  }
  const wake = () => {
    if (!handle && open()) {
      last = performance.now();
      handle = requestAnimationFrame(step);
    }
  };
  function toggleCruise() {
    if (cruise) {
      brake();
      return;
    }
    const current = input();
    const travel =
      Math.hypot(current.forward, current.right) > 0.02
        ? current
        : lastTravel && performance.now() - lastTravel.time < 1800
          ? lastTravel
          : null;
    if (!travel) {
      feedback("Move first, then tap Cruise");
      return;
    }
    cruising({ right: travel.right, forward: travel.forward });
    wake();
  }
  function input() {
    const key = (k) => +keys.has("Key" + k);
    const bound = (v) => Math.max(-1, Math.min(1, v));
    return {
      right: bound(key("D") - key("A") + sticks[1].x),
      forward: bound(key("W") - key("S") + sticks[1].y),
      up: bound(key("R") - key("F") + sticks[0].y),
      turn: bound(key("E") - key("Q") + sticks[0].x),
    };
  }
  function step(now) {
    handle = 0;
    if (
      !open() ||
      blocked() ||
      document.hidden ||
      document.querySelector("dialog[open]")
    ) {
      brake();
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const command = input();
    if (cruise) Object.assign(command, cruise);
    else if (command.right || command.forward)
      lastTravel = { ...command, time: now };
    const boost = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const mode = boost
      ? $("pace").value === "cine"
        ? "normal"
        : "explore"
      : $("pace").value;
    const delta = advance(velocity, command, mode, dt);
    if (move(delta, $("hold").value === "agl")) {
      brake();
      feedback("Edge of regional terrain · Hovering");
      return;
    }
    display();
    if (axes.some((k) => velocity[k] || command[k]))
      handle = requestAnimationFrame(step);
  }
  for (const side of ["left", "right"]) {
    const pad = $(side + "Stick"),
      thumb = pad.querySelector("i");
    let id = null,
      box;
    const stick = {
      x: 0,
      y: 0,
      release() {
        id = null;
        stick.x = stick.y = 0;
        thumb.style.transform = "";
        pad.classList.remove("held");
      },
    };
    sticks.push(stick);
    const steer = (e) => {
      if (e.pointerId !== id) return;
      const r = box.width * 0.37;
      const x = (e.clientX - box.left - box.width / 2) / r,
        y = (box.top + box.height / 2 - e.clientY) / r;
      const scale = r / Math.max(1, Math.hypot(x, y));
      thumb.style.transform =
        "translate(" + x * scale + "px," + -y * scale + "px)";
      [stick.x, stick.y] = deflection(x, y);
      wake();
    };
    pad.onpointerdown = (e) => {
      if (id !== null || e.button !== 0) return;
      e.preventDefault();
      if (side === "right") cruising(null);
      id = e.pointerId;
      box = pad.getBoundingClientRect();
      pad.setPointerCapture(id);
      pad.classList.add("held");
      steer(e);
    };
    pad.onpointermove = steer;
    pad.onpointercancel =
      pad.onlostpointercapture =
      pad.onpointerup =
        (e) => {
          if (id === e.pointerId) stick.release();
        };
  }
  $("tilt").oninput = () => tilt(+$("tilt").value);
  $("brake").onclick = brake;
  $("cruise").onclick = toggleCruise;
  $("pilotHome").onclick = () => {
    brake();
    home();
  };
  panel.addEventListener("click", (e) => {
    if (e.detail) e.target.closest("button")?.blur();
  });
  panel.addEventListener("change", (e) => e.target.blur());
  addEventListener("keydown", (e) => {
    if (
      !open() ||
      !codes.includes(e.code) ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      blocked() ||
      document.querySelector("dialog[open]")
    )
      return;
    if (
      e.target.closest("input,select,textarea,[contenteditable]") &&
      e.code !== "Escape" &&
      e.code !== "Space"
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape") return exit();
    if (e.code === "Space") return brake();
    if (e.code === "Home") return $("pilotHome").click();
    if (e.code === "KeyC") return toggleCruise();
    if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) cruising(null);
    keys.add(e.code);
    wake();
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", brake);
  addEventListener("resize", () => {
    if (open()) brake();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) brake();
  });
  const sync = (angle) => {
    if (!open()) return;
    $("tilt").value = Math.round(angle);
    $("tiltValue").textContent = Math.round(angle) + "°";
  };
  return {
    brake,
    sync,
    follow: () => $("hold").value === "agl",
    set(on, angle) {
      brake();
      panel.hidden = !on;
      document.body.classList.toggle("piloting", on);
      if (on) {
        $("flightHint").textContent = matchMedia("(pointer: coarse)").matches
          ? "Drag scene to aim · Double tap to level"
          : "WASD move · Q/E turn · R/F lift · Space brake";
        sync(angle);
      }
    },
  };
}
