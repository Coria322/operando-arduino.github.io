(() => {
  "use strict";

  const COMPONENTS = [
    { id: "usb", label: "Puerto USB tipo B" },
    { id: "power-jack", label: "Conector de alimentación (jack DC)" },
    { id: "voltage-regulator", label: "Regulador de voltaje" },
    { id: "reset", label: "Botón de reset" },
    { id: "icsp", label: "Header ICSP" },
    { id: "usb-chip", label: "Chip USB-Serial (ATmega16U2)" },
    { id: "crystal", label: "Cristal oscilador de 16 MHz" },
    { id: "tx-rx-led", label: "LEDs TX / RX" },
    { id: "power-led", label: "LED de encendido (ON)" },
    { id: "microcontroller", label: "Microcontrolador ATmega328P" },
    { id: "l-led", label: "LED integrado (pin 13 / L)" },
    { id: "digital-pins", label: "Pines digitales (0–13)" },
    { id: "analog-pins", label: "Pines de entrada analógica (A0–A5)" },
    { id: "power-pins", label: "Pines de alimentación (5V, 3V3, GND, VIN)" }
  ];

  const MAX_LIVES = 3;

  const labelListEl = document.getElementById("label-list");
  const hotspotsEl = document.getElementById("hotspots");
  const boardFrame = document.getElementById("board-frame");
  const timerEl = document.getElementById("timer");
  const mistakesEl = document.getElementById("mistakes");
  const progressEl = document.getElementById("progress");
  const livesEl = document.getElementById("lives");
  const instructionEl = document.getElementById("instruction");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayText = document.getElementById("overlay-text");
  const overlayBtn = document.getElementById("overlay-btn");

  let armedId = null;
  let solvedCount = 0;
  let mistakes = 0;
  let lives = MAX_LIVES;
  let seconds = 0;
  let timerHandle = null;
  let timerStarted = false;
  let gameOver = false;

  // ---------- Audio (no external assets) ----------
  let audioCtx = null;
  function getCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    return audioCtx;
  }

  function buzz() {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.4);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  }

  function chime() {
    const ctx = getCtx();
    [523, 659].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.09;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  function fanfare() {
    const ctx = getCtx();
    [523, 659, 784, 1046].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  // ---------- Setup ----------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildLabelList() {
    labelListEl.innerHTML = "";
    const shuffled = shuffle(COMPONENTS);
    shuffled.forEach((c) => {
      const li = document.createElement("li");
      li.className = "label-chip";
      li.dataset.id = c.id;
      li.textContent = c.label;
      li.tabIndex = 0;
      li.addEventListener("click", () => armLabel(c.id, li));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          armLabel(c.id, li);
        }
      });
      labelListEl.appendChild(li);
    });
  }

  function armLabel(id, li) {
    if (gameOver || li.classList.contains("done")) return;
    document.querySelectorAll(".label-chip.armed").forEach((el) => el.classList.remove("armed"));
    if (armedId === id) {
      armedId = null;
      instructionEl.textContent = "Selecciona una etiqueta de la lista y luego toca el punto de la placa que le corresponde.";
      return;
    }
    armedId = id;
    li.classList.add("armed");
    const comp = COMPONENTS.find((c) => c.id === id);
    instructionEl.textContent = `Etiqueta armada: "${comp.label}". Ahora toca el punto correspondiente en la placa.`;
  }

  function startTimer() {
    if (timerStarted) return;
    timerStarted = true;
    timerHandle = setInterval(() => {
      seconds++;
      const m = String(Math.floor(seconds / 60)).padStart(2, "0");
      const s = String(seconds % 60).padStart(2, "0");
      timerEl.textContent = `${m}:${s}`;
    }, 1000);
  }

  function stopTimer() {
    clearInterval(timerHandle);
  }

  function updateHud() {
    mistakesEl.textContent = String(mistakes);
    progressEl.textContent = `${solvedCount}/${COMPONENTS.length}`;
  }

  function loseLife() {
    lives--;
    const fuseEls = livesEl.querySelectorAll(".fuse");
    const spentIndex = MAX_LIVES - lives - 1;
    if (fuseEls[spentIndex]) fuseEls[spentIndex].classList.add("spent");
  }

  function flashBoard(kind) {
    const cls = kind === "danger" ? "flash-danger" : "flash-success";
    boardFrame.classList.add(cls);
    if (kind === "danger") boardFrame.classList.add("shake");
    setTimeout(() => {
      boardFrame.classList.remove(cls, "shake");
    }, 350);
  }

  function handleHotspotClick(hotspotEl) {
    if (gameOver) return;
    if (!armedId) {
      instructionEl.textContent = "Primero selecciona una etiqueta de la lista de la derecha.";
      return;
    }
    startTimer();

    const targetId = hotspotEl.dataset.id;
    if (hotspotEl.classList.contains("solved")) return;

    if (targetId === armedId) {
      // correct
      hotspotEl.classList.add("solved");
      const comp = COMPONENTS.find((c) => c.id === armedId);
      addTag(hotspotEl, comp.label, false);
      const li = labelListEl.querySelector(`.label-chip[data-id="${armedId}"]`);
      if (li) {
        li.classList.remove("armed");
        li.classList.add("done");
      }
      solvedCount++;
      armedId = null;
      chime();
      flashBoard("success");
      instructionEl.textContent = "Correcto. Elige la siguiente etiqueta.";
      updateHud();
      if (solvedCount === COMPONENTS.length) {
        winGame();
      }
    } else {
      // wrong
      mistakes++;
      buzz();
      flashBoard("danger");
      hotspotEl.classList.add("wrong-flash");
      setTimeout(() => hotspotEl.classList.remove("wrong-flash"), 350);
      loseLife();
      updateHud();
      instructionEl.textContent = "Ese no es el componente correcto para ese punto. Inténtalo de nuevo.";
      if (lives <= 0) {
        loseGame();
      }
    }
  }

  function addTag(hotspotEl, text, revealedStyle) {
    const cx = parseFloat(hotspotEl.querySelector(".dot").getAttribute("cx"));
    const cy = parseFloat(hotspotEl.querySelector(".dot").getAttribute("cy"));
    const tag = document.createElementNS("http://www.w3.org/2000/svg", "text");
    tag.setAttribute("x", cx);
    tag.setAttribute("y", cy - 22);
    tag.setAttribute("text-anchor", "middle");
    tag.setAttribute("class", "hotspot-tag" + (revealedStyle ? " tag-revealed" : ""));
    tag.textContent = text.length > 26 ? text.slice(0, 24) + "…" : text;
    hotspotsEl.appendChild(tag);
  }

  function winGame() {
    gameOver = true;
    stopTimer();
    fanfare();
    overlayTitle.textContent = "¡Placa armada con éxito!";
    overlayText.textContent = `Identificaste los ${COMPONENTS.length} componentes en ${timerEl.textContent} con ${mistakes} error(es). Buen trabajo de laboratorio.`;
    overlayBtn.textContent = "Jugar de nuevo";
    overlay.classList.add("visible");
  }

  function loseGame() {
    gameOver = true;
    stopTimer();
    buzz();
    revealRemaining();
    overlayTitle.textContent = "¡Cortocircuito!";
    overlayText.textContent = `Se agotaron los fusibles. Cometiste ${mistakes} error(es). Se muestran las respuestas restantes en gris.`;
    overlayBtn.textContent = "Reintentar";
    overlay.classList.add("visible");
  }

  function revealRemaining() {
    document.querySelectorAll(".hotspot").forEach((h) => {
      if (!h.classList.contains("solved")) {
        h.classList.add("revealed");
        const comp = COMPONENTS.find((c) => c.id === h.dataset.id);
        addTag(h, comp.label, true);
      }
    });
  }

  function resetGame() {
    armedId = null;
    solvedCount = 0;
    mistakes = 0;
    lives = MAX_LIVES;
    seconds = 0;
    timerStarted = false;
    gameOver = false;
    stopTimer();
    timerEl.textContent = "00:00";
    updateHud();
    overlay.classList.remove("visible");
    instructionEl.textContent = "Selecciona una etiqueta de la lista y luego toca el punto de la placa que le corresponde.";

    livesEl.querySelectorAll(".fuse").forEach((f) => f.classList.remove("spent"));

    document.querySelectorAll(".hotspot").forEach((h) => {
      h.classList.remove("solved", "wrong-flash", "revealed");
    });
    document.querySelectorAll(".hotspot-tag").forEach((t) => t.remove());

    buildLabelList();
  }

  // ---------- Wire up ----------
  document.querySelectorAll(".hotspot").forEach((h) => {
    h.addEventListener("click", () => handleHotspotClick(h));
    h.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleHotspotClick(h);
      }
    });
  });

  overlayBtn.addEventListener("click", resetGame);

  buildLabelList();
  updateHud();
})();
