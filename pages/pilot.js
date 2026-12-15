// Camera drone. Stick values are centred commands in the aircraft's frame.
// Flight time is wall time and is independent of the forecast clock.
// Travel (m/s), climb (m/s), turn (degrees/s). Drag the view for large turns.
const limits = {
  cine: [5, 2, 9],
  normal: [20, 6, 19],
  explore: [100, 25, 31],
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

// Extra travel at the rim has no inertia. Backing off must restore fine
// control immediately, even when crossing a valley at a kilometre a second.
const maximum = { cine: [50, 15], normal: [500, 120], explore: [1000, 300] };
function ramp(held, strength, dt) {
  if (strength <= 0.85) return 0;
  return Math.min(4.5, held + dt);
}
function fraction(held, strength) {
  const edge = Math.min(1, Math.max(0, (strength - 0.85) / 0.13));
  return edge * edge * (3 - 2 * edge) * (Math.max(0, held - 0.5) / 4) ** 2;
}
export function flightStep(v, held, input, mode, dt, cruise = null) {
  const xy = Math.hypot(input.right, input.forward);
  const z = Math.abs(input.up);
  if (input.right * v.right + input.forward * v.forward < 0) held.xy = 0;
  if (input.up * v.up < 0) held.z = 0;
  held.xy = ramp(held.xy, cruise ? 0 : xy, dt);
  held.z = ramp(held.z, z, dt);
  if (!xy || cruise) v.right = v.forward = 0;
  if (!z) v.up = 0;
  const delta = advance(
    v,
    cruise ? { ...input, forward: 0, right: 0 } : input,
    mode,
    dt,
  );
  const extra =
    ((maximum[mode][0] - limits[mode][0]) * fraction(held.xy, xy)) / (xy || 1);
  const climb =
    (maximum[mode][1] - limits[mode][1]) *
    fraction(held.z, z) *
    Math.sign(input.up);
  const speed = {
    right: cruise ? cruise.right : v.right + extra * input.right,
    forward: cruise ? cruise.forward : v.forward + extra * input.forward,
    up: v.up + climb,
  };
  for (const k of ["right", "forward"])
    delta[k] = cruise ? dt * speed[k] : delta[k] + dt * extra * input[k];
  delta.up += dt * climb;
  return { delta, speed };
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
 <select id="pace" aria-label="Flight speed" title="Base speed · Hold at the edge to accelerate">
 <option value="cine">Cine · 5 m/s</option><option value="normal" selected>Normal · 20 m/s</option><option value="explore">Explore · 100 m/s</option></select>
 <label id="cruiseControl" hidden>
   <output for="cruiseSpeed" id="cruiseValue"></output>
   <input id="cruiseSpeed" type="range" min="1" max="1800" step="1" aria-label="Cruise speed in kilometres per hour">
 </label>
 <select id="hold" aria-label="Altitude mode" title="Altitude mode">
 <option value="msl">Hold MSL</option><option value="agl">Follow terrain</option></select>
 <button id="cruise" aria-pressed="false" title="Cruise ahead or hold current movement (C)">Cruise</button>
 <button id="brake" title="Brake and hover (Space)" aria-label="Brake and hover"><svg viewBox="0 0 24 24"><path d="M8 6v12M16 6v12"/></svg></button>
 <button id="pilotHome" title="Back to starting view (Home)" aria-label="Back to starting view"><svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8M6 9v11h12V9M10 20v-6h4v6"/></svg></button>
 </div>
 <div class="flightDeck">
   <div class="pads">
     <div class="stick" id="leftStick" role="group" aria-label="Climb, descend and turn" title="R / F to climb or descend, Q / E to turn">
       <i></i><span>Up</span><span>Down</span><b>↺</b><b>↻</b>
     </div>
     <div class="stick" id="rightStick" role="group" aria-label="Forward, back and sideways" title="W / S for forward or back, A / D for sideways">
       <i></i><span>Forward</span><span>Back</span><b>←</b><b>→</b>
     </div>
     <label class="tiltLever">Tilt<input type="range" id="tilt" min="-89" max="77" step="1" aria-label="Camera tilt in degrees"><span id="tiltValue"></span></label>
   </div>
   <div id="telemetry"></div>
   <div class="flightState"><span id="flightSpeed" title="Hold at the edge to accelerate · Space to brake"></span></div>
 </div>`;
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
    held = { xy: 0, z: 0 },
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
    waitingSince = 0,
    lastTravel = null;
  const open = () => !panel.hidden;
  const button = $("cruise");
  const slider = $("cruiseSpeed");
  const setSpeed = () => {
    const kph = +slider.value;
    $("cruiseValue").textContent = kph + " km/h";
    slider.setAttribute("aria-valuetext", kph + " km/h");
    if (cruise) {
      const scale = kph / (3.6 * Math.hypot(cruise.right, cruise.forward));
      cruise.right *= scale;
      cruise.forward *= scale;
    }
  };
  slider.oninput = setSpeed;
  const preset = () => { slider.value = limits[$("pace").value][0] * 3.6; };
  preset();
  const cruising = (value) => {
    $("pace").hidden = !!value;
    $("cruiseControl").hidden = !value;
    cruise = value;
    button.setAttribute("aria-pressed", String(!!value));
  };
  const display = (speed = velocity) => {
    const v = Math.hypot(speed.forward, speed.right);
    const text =
      v < 0.05
        ? Math.abs(speed.up) < 0.05
          ? "Hover"
          : speed.up > 0
            ? "↑ " + formatSpeed(speed.up)
            : "↓ " + formatSpeed(-speed.up)
        : formatSpeed(v);
    if ($("flightSpeed").textContent !== text)
      $("flightSpeed").textContent = text;
  };
  function brake() {
    cancelAnimationFrame(handle);
    handle = 0;
    last = waitingSince = 0;
    cruising(null);
    lastTravel = null;
    keys.clear();
    sticks.forEach((s) => s.release());
    held.xy = held.z = 0;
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
    // Only lock a sideways or reverse vector while it is commanded.
    // Once hovering, Cruise always starts along the current view bearing.
    const cmd = input();
    const travel = (cmd.forward || cmd.right) && lastTravel;
    if (travel) slider.value = Math.round(Math.hypot(travel.right, travel.forward)*3.6);
    cruising(travel ? {right:travel.right, forward:travel.forward} : {right:0, forward:1});
    setSpeed();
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
    const boost = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const mode = boost
      ? $("pace").value === "cine"
        ? "normal"
        : "explore"
      : $("pace").value;
    const { delta, speed } = flightStep(
      velocity,
      held,
      command,
      mode,
      dt,
      cruise,
    );
    if (
      !cruise &&
      (command.right || command.forward) &&
      (speed.forward || speed.right)
    )
      lastTravel = speed;
    else lastTravel = null;
    const edge = move(delta, $("hold").value === "agl");
    // A slow download can exhaust the overlap. Keep Cruise armed while
    // paused without accumulating distance, and honour Brake immediately.
    const waiting = edge === "forecast" ? "forecast" : edge === "loading" ? "terrain" : null;
    if (waiting && cruise && (!waitingSince || now-waitingSince < 30000)) {
      waitingSince ||= now;
      $("flightSpeed").textContent = "Loading " + waiting + "…";
      handle = requestAnimationFrame(step);
      return;
    }
    waitingSince = 0;
    if (edge) {
      brake();
      feedback((waiting ? "Unable to load " + waiting : edge) + " · Hovering");
      return;
    }
    display(speed);
    if (cruise || axes.some((k) => velocity[k] || command[k]))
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
  $("pace").onchange = () => { brake(); preset(); };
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
    $("tiltValue").textContent = angle.toFixed(1) + "°";
  };
  return {
    brake,
    sync,
    follow: () => $("hold").value === "agl",
    set(on, angle) {
      brake();
      panel.hidden = !on;
      document.body.classList.toggle("piloting", on);
      const direction = $("direction");
      if (on) {
        $("telemetry").append(direction);
        panel.querySelector(".flightState").append($("flightWeather"));
        sync(angle);
      } else {
        $("graph").before(direction);
        $("flightReadings").append($("flightWeather"));
      }
    },
  };
}
