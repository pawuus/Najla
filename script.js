/// Read URL params
const params = new URLSearchParams(window.location.search);
const name = params.get("name") || "Najla";
let candleCount = parseInt(params.get("candles")) || 4;
candleCount = Math.min(Math.max(candleCount, 1), 30);

const birthdayText = document.getElementById("birthdayText");
birthdayText.innerHTML = `
  <div id="mainTitle">Happy Birthday, ${name}!</div>
  <div id="subTitle">blow the candle please >_&lt; !</div>
`;

const cake = document.getElementById("cake");

const colors = [
  "green-candle",
  "purple-candle",
  "blue-candle",
  "yellow-candle",
];
const CAKE_VISUAL_WIDTH = 35;

function createCandles(count) {
  cake.innerHTML = "";
  const CANDLE_VISUAL_WIDTH = 2;
  const availableWidth = CAKE_VISUAL_WIDTH;
  const candlesPerRow = 6;
  const rowCount = Math.ceil(count / candlesPerRow);
  const shiftAmount = 4;

  for (let i = 0; i < count; i++) {
    const candle = document.createElement("div");
    candle.classList.add("candle");
    const colorClass = colors[Math.floor(Math.random() * colors.length)];
    candle.classList.add(colorClass);

    const row = Math.floor(i / candlesPerRow);
    const col = i % candlesPerRow;
    const totalCandlesInRow = Math.min(
      candlesPerRow,
      count - row * candlesPerRow
    );
    const rowSpacing = availableWidth / (totalCandlesInRow + 1);

    const leftBase = rowSpacing * (col + 1) - CANDLE_VISUAL_WIDTH / 2 + 5;
    const rowShift = row % 2 === 0 ? 0 : shiftAmount;

    candle.style.position = "absolute";
    candle.style.top = `${10 + row * 3}px`;
    candle.style.left = `${leftBase - rowShift + 4}px`;

    cake.appendChild(candle);
  }
}

createCandles(candleCount);

// === Microphone / Blow Detection ===
// Tune these if the candles blow out too easily or not at all.
// Tip: open the page with ?debug=1 to see the live mic level on screen,
// and ?level=120 to try a different trigger level without editing the code.
const BLOW_MIN_LEVEL = parseInt(params.get("level")) || 150; // never trigger below this (0-255)
const BLOW_MARGIN = 50;     // must also be this far above the room's background noise
const BLOW_HOLD_MS = 150;   // how long the sound must stay loud
const CALIBRATE_MS = 1000;  // listen to the quiet room first (don't blow yet!)

let candlesBlown = false;

// Fallback when the microphone can't be used: any tap / key blows the candles
function enableManualBlow() {
  if (debugUI) debugUI.mic.textContent = "mic      : unavailable (use http://localhost or https://) - tap/key fallback is on";
  const subTitle = document.getElementById("subTitle");
  if (subTitle) {
    subTitle.textContent = "mic isn't available :( tap the screen or press any key to blow the candles >_<";
  }
  const trigger = () => {
    document.removeEventListener("click", trigger);
    document.removeEventListener("keydown", trigger);
    blowOutCandles();
  };
  document.addEventListener("click", trigger);
  document.addEventListener("keydown", trigger);
}

async function startMicDetection() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    console.error("No microphone API. Open the page via https:// or http://localhost, not file://");
    enableManualBlow();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Browsers treat a blow as wind noise and filter it out unless these are off
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    // Browsers can keep the audio context "suspended" until the user interacts with the page
    const resume = () => {
      if (audioContext.state === "suspended") audioContext.resume();
    };
    resume();
    ["click", "keydown", "touchstart"].forEach((ev) =>
      document.addEventListener(ev, resume)
    );

    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    // A blow is a burst of low-frequency "whoosh": look at roughly 0 - 1 kHz
    const binHz = audioContext.sampleRate / analyser.fftSize;
    const lastBin = Math.max(2, Math.floor(1000 / binHz));

    const startTime = performance.now();
    let baselineSum = 0;
    let baselineCount = 0;
    let baseline = 0;
    let loudSince = null;

    function detectBlow() {
      if (candlesBlown) return;

      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 1; i <= lastBin; i++) sum += data[i];
      const level = sum / lastBin;
      const now = performance.now();
      const calibrating = now - startTime < CALIBRATE_MS;
      const threshold = Math.max(BLOW_MIN_LEVEL, baseline + BLOW_MARGIN);

      if (calibrating) {
        baselineSum += level;
        baselineCount++;
        baseline = baselineSum / baselineCount;
      } else if (level > threshold) {
        if (loudSince === null) loudSince = now;
        if (now - loudSince >= BLOW_HOLD_MS) {
          blowOutCandles();
          return;
        }
      } else {
        loudSince = null;
      }

      if (debugUI) {
        debugUI.mic.textContent =
          `mic level : ${level.toFixed(0)}\n` +
          `room noise: ${baseline.toFixed(0)}\n` +
          `needs     : > ${threshold.toFixed(0)}\n` +
          `context   : ${audioContext.state}` +
          (calibrating ? "\ncalibrating... stay quiet" : "");
      }

      requestAnimationFrame(detectBlow);
    }

    detectBlow();
  } catch (err) {
    console.error("Mic access error:", err);
    enableManualBlow();
  }
}

function blowOutCandles() {
  if (candlesBlown) return;
  candlesBlown = true;
  playSong(); // 🎵 start the birthday song
  const candles = document.querySelectorAll(".candle");
  candles.forEach((candle) => {
    const delay = Math.random() * 1000;
    setTimeout(() => {
      colors.forEach((color) => {
        if (candle.classList.contains(color)) {
          candle.classList.add("blown");
        }
      });
    }, delay);
  });

  // Update subTitle after short delay
  setTimeout(() => {
    const subTitle = document.getElementById("subTitle");
    subTitle.textContent = `Yayy! Wishing you the happiest birthday ever!! 🎉`;
  }, 1200);

  // Show the love letter once the candles are out
  setTimeout(showLoveLetter, 2800);
}

// === Debug panel: open the page with ?debug=1 ===
function makeDebugUI() {
  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;top:8px;left:8px;z-index:200;padding:6px 10px;border:2px solid #333;" +
    "font:14px monospace;color:#333;background:#fff;";
  const mic = document.createElement("div");
  const song = document.createElement("div");
  [mic, song].forEach((el) => {
    el.style.whiteSpace = "pre";
    el.style.background = "transparent";
  });
  mic.textContent = "mic      : starting...";
  const btn = document.createElement("button");
  btn.textContent = "TEST: blow candles + music";
  btn.style.cssText = "margin-top:6px;font:14px monospace;cursor:pointer;";
  // a click is a real user gesture, so this tests the song without needing the mic
  btn.addEventListener("click", () => blowOutCandles());
  box.append(mic, song, btn);
  document.body.appendChild(box);
  return { mic, song };
}
const debugUI = params.get("debug") ? makeDebugUI() : null;

// === Birthday song ===
// 🎵 Put your audio file next to index.html and set its name here (mp3 / ogg / wav).
// (or try another file quickly with ?song=other.mp3)
const SONG_SRC = params.get("song") || "song>mp3";
const birthdaySong = new Audio();
birthdaySong.preload = "auto";
birthdaySong.volume = 0.8; // 0.0 - 1.0
birthdaySong.loop = false; // true = repeat until paused

const musicBtn = document.getElementById("musicBtn");
musicBtn.style.zIndex = "110"; // stay clickable above the letter overlay
let songRequested = false;
let songFailed = false;
let attentionAnim = null;

function setSongStatus(text) {
  if (debugUI) debugUI.song.textContent = `song     : ${text}`;
}

function updateMusicBtn() {
  const playing = !birthdaySong.paused;
  musicBtn.textContent = songFailed ? "⚠️" : playing ? "🔊" : "🔇";
  const label = songFailed
    ? `Could not load ${SONG_SRC}`
    : playing
    ? "Pause music"
    : "Play music";
  musicBtn.setAttribute("aria-label", label);
  musicBtn.title = label;
  if (playing && attentionAnim) {
    attentionAnim.cancel();
    attentionAnim = null;
  }
}

// Makes the button bounce when the browser blocked autoplay, so it's obvious what to tap
function pulseMusicBtn() {
  if (attentionAnim || !musicBtn.animate) return;
  attentionAnim = musicBtn.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }],
    { duration: 900, iterations: Infinity }
  );
}

birthdaySong.addEventListener("loadstart", () => setSongStatus(`loading "${SONG_SRC}"...`));
birthdaySong.addEventListener("canplaythrough", () => setSongStatus(`loaded "${SONG_SRC}" OK`));
birthdaySong.addEventListener("error", () => {
  songFailed = true;
  const code = birthdaySong.error ? birthdaySong.error.code : "?";
  console.error(
    `Could not load "${SONG_SRC}" (media error ${code}). Check the file name (watch for song.mp3.mp3), ` +
      `that it is in the same folder as index.html, and open the page via http://localhost, not file://.`
  );
  setSongStatus(`FAILED to load "${SONG_SRC}" - see console`);
  updateMusicBtn();
});
["play", "pause", "ended"].forEach((ev) =>
  birthdaySong.addEventListener(ev, updateMusicBtn)
);
birthdaySong.src = SONG_SRC; // set last, after the listeners exist

function playSong() {
  songRequested = true;
  musicBtn.hidden = false;
  birthdaySong.play().catch((err) => {
    // Browsers block sound until the visitor has clicked/tapped the page
    console.warn("Song could not start automatically:", err);
    setSongStatus(`blocked (${err.name}) - tap the speaker button`);
    if (err.name === "NotAllowedError") pulseMusicBtn();
  });
  updateMusicBtn();
}

musicBtn.addEventListener("click", () => {
  if (birthdaySong.paused) {
    birthdaySong.play().catch((err) => console.warn("Song error:", err));
  } else {
    birthdaySong.pause();
  }
});

// "Unlock" audio on the visitor's first click / key / touch, so the song is
// allowed to start later when the candles are blown (that moment isn't a click).
const unlockEvents = ["pointerdown", "keydown", "touchstart"];
function unlockSong() {
  unlockEvents.forEach((ev) => document.removeEventListener(ev, unlockSong));
  if (candlesBlown || songRequested) return;
  birthdaySong.muted = true;
  birthdaySong
    .play()
    .then(() => {
      if (!songRequested) {
        birthdaySong.pause();
        birthdaySong.currentTime = 0;
      }
      birthdaySong.muted = false;
    })
    .catch(() => {
      birthdaySong.muted = false;
    });
}
unlockEvents.forEach((ev) => document.addEventListener(ev, unlockSong));

// === Love letter ===
// ✍️ Edit your letter here (each item = one paragraph).
// Sender name can also come from the URL: ?name=Najla&from=Someone
const LETTER_FROM = params.get("from") || "Someone who adores you";
const LETTER_PARAGRAPHS = [
  "Another year, another candle on the cake, and somehow you still manage to make every ordinary day feel a little brighter.",
  "I don't say it often enough, so I'm putting it here in pixels: I'm really glad you exist, and even gladder that I get to know you.",
  "I hope this year gives you everything you quietly wish for, the big things and the tiny ones, and that you laugh so hard your cheeks hurt.",
  "Whatever you wished for just now, I'm rooting for it with my whole heart.",
];

const letterOverlay = document.getElementById("letterOverlay");
const envelopeBtn = document.getElementById("envelopeBtn");
const letterCard = document.getElementById("letterCard");
const letterClose = document.getElementById("letterClose");
const letterFab = document.getElementById("letterFab");
const letterBody = document.getElementById("letterBody");
const letterGhost = document.getElementById("letterGhost");
const letterSign = document.getElementById("letterSign");

// textContent (not innerHTML) so URL params can't inject markup
document.getElementById("letterGreeting").textContent = `Dear ${name},`;
letterSign.textContent = `With all my love,\n${LETTER_FROM}`;

let letterShown = false;
let isTyping = false;
let typeTimer = null;
let typedEls = [];

function buildLetter() {
  letterBody.innerHTML = "";
  letterGhost.innerHTML = "";
  typedEls = LETTER_PARAGRAPHS.map((text) => {
    const ghost = document.createElement("p");
    ghost.textContent = text;
    letterGhost.appendChild(ghost);
    const para = document.createElement("p");
    letterBody.appendChild(para);
    return para;
  });
}

function finishTyping() {
  clearTimeout(typeTimer);
  isTyping = false;
  typedEls.forEach((el, i) => {
    el.textContent = LETTER_PARAGRAPHS[i];
  });
  letterSign.classList.add("visible");
}

function typeLetter() {
  clearTimeout(typeTimer);
  buildLetter();
  letterSign.classList.remove("visible");
  isTyping = true;
  let p = 0;
  let c = 0;

  function step() {
    if (p >= LETTER_PARAGRAPHS.length) {
      isTyping = false;
      letterSign.classList.add("visible");
      return;
    }
    const text = LETTER_PARAGRAPHS[p];
    c++;
    typedEls[p].textContent = text.slice(0, c);
    if (c >= text.length) {
      p++;
      c = 0;
      typeTimer = setTimeout(step, 500); // pause between paragraphs
    } else {
      typeTimer = setTimeout(step, 30);
    }
  }
  step();
}

function showLoveLetter() {
  if (letterShown) return;
  letterShown = true;
  letterOverlay.classList.add("show"); // envelope stage
}

function openLetter(animate) {
  letterOverlay.classList.add("show", "open");
  letterFab.hidden = true;
  if (animate) {
    typeLetter();
  } else {
    buildLetter();
    finishTyping();
  }
}

function closeLetter() {
  clearTimeout(typeTimer);
  isTyping = false;
  letterOverlay.classList.remove("show");
  letterFab.hidden = false;
}

envelopeBtn.addEventListener("click", () => {
  if (songRequested && birthdaySong.paused && !birthdaySong.ended) playSong();
  openLetter(true);
});
letterFab.addEventListener("click", () => openLetter(false));
letterClose.addEventListener("click", closeLetter);
// click the card while it's typing = skip to the full letter
letterCard.addEventListener("click", () => {
  if (isTyping) finishTyping();
});
// click the dimmed background to close
letterOverlay.addEventListener("click", (e) => {
  if (e.target === letterOverlay && letterOverlay.classList.contains("open")) {
    closeLetter();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && letterOverlay.classList.contains("show")) {
    closeLetter();
  }
});

startMicDetection();