// Shows script errors on the page itself (so you don't need to open the console)
window.addEventListener("error", (e) => {
  let box = document.getElementById("errorBanner");
  if (!box) {
    box = document.createElement("div");
    box.id = "errorBanner";
    box.style.cssText =
      "position:fixed;left:8px;right:8px;bottom:8px;z-index:300;padding:8px 12px;" +
      "border:3px solid #333;background:#ffd1dc;color:#333;font:14px monospace;white-space:pre-wrap;";
    document.body.appendChild(box);
  }
  box.textContent +=
    `⚠️ Script error: ${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})\n` +
    "Make sure index.html, style.css and script.js are ALL the latest versions, in the same folder.\n";
});

// Read URL params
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
    el.style.whiteSpace = "pre-wrap";
    el.style.maxWidth = "min(480px, 90vw)";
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
// 🎵 Where your song lives: put the file(s) in this folder, named "song" + extension.
const SONG_DIR = "audio/";
const SONG_NAME = "song";
// Tried in this order until one plays. TIP: also add an ogg version (song.ogg) -
// it plays in every browser, including Linux browsers that have no MP3 codec.
const SONG_EXTS = ["mp3", "ogg", "wav", "m4a"];
// If NO file can be played, play a built-in 8-bit "Happy Birthday" instead of silence
const USE_CHIPTUNE_FALLBACK = true;

// (or try one file quickly with ?song=audio/other.mp3)
// The song is also embedded inside the page (song-data.js), which works regardless of
// folders / servers. Those are tried first, then the loose files in SONG_DIR.
const SONG_LABELS = {};
function songLabel(src) {
  return SONG_LABELS[src] || src;
}
function embeddedSong(ext, mime) {
  try {
    const b64 = window.SONG_DATA && window.SONG_DATA[ext];
    if (!b64) return null;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    SONG_LABELS[url] = `embedded ${ext} song`;
    return url;
  } catch (e) {
    console.warn("Could not read embedded song:", e);
    return null;
  }
}
const SONG_CANDIDATES = params.get("song")
  ? [params.get("song")]
  : [
      embeddedSong("mp3", "audio/mpeg"),
      embeddedSong("ogg", "audio/ogg"),
      ...SONG_EXTS.map((ext) => `${SONG_DIR}${SONG_NAME}.${ext}`),
    ].filter(Boolean);
let songIndex = 0;
let SONG_SRC = SONG_CANDIDATES[0];

// ---- Built-in fallback: 8-bit "Happy Birthday" (public domain), no audio file needed ----
const HB = { G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
const HB_BEAT = 0.55; // seconds per beat
const HB_NOTES = [
  [HB.G4, 0.75], [HB.G4, 0.25], [HB.A4, 1], [HB.G4, 1], [HB.C5, 1], [HB.B4, 2],
  [HB.G4, 0.75], [HB.G4, 0.25], [HB.A4, 1], [HB.G4, 1], [HB.D5, 1], [HB.C5, 2],
  [HB.G4, 0.75], [HB.G4, 0.25], [HB.G5, 1], [HB.E5, 1], [HB.C5, 1], [HB.B4, 1], [HB.A4, 1],
  [HB.F5, 0.75], [HB.F5, 0.25], [HB.E5, 1], [HB.C5, 1], [HB.D5, 1], [HB.C5, 2],
];
const chiptune = {
  ctx: null,
  total: 0,
  done: false,
  timer: null,
  onchange() {},
  get ended() {
    return this.done;
  },
  get paused() {
    return this.done || !this.ctx || this.ctx.state !== "running";
  },
  _schedule() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.ctx.onstatechange = () => this.onchange();
    this.done = false;
    let t = 0.1;
    HB_NOTES.forEach(([freq, beats]) => {
      const dur = beats * HB_BEAT;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
      gain.gain.setValueAtTime(0.1, t + dur * 0.8);
      gain.gain.linearRampToValueAtTime(0, t + dur * 0.95);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
      t += dur;
    });
    this.total = t;
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.ctx && this.ctx.state === "running" && this.ctx.currentTime >= this.total) {
        clearInterval(this.timer);
        this.done = true;
        this.ctx.suspend();
        this.onchange();
      }
    }, 250);
  },
  play() {
    if (!this.ctx || this.done) {
      if (this.ctx) this.ctx.close();
      this._schedule();
    }
    return this.ctx.resume(); // stays pending until the visitor has tapped the page, if autoplay is blocked
  },
  pause() {
    if (this.ctx) this.ctx.suspend();
  },
  // called on every tap / key: resume if we're waiting for permission to start
  nudge() {
    if (this.ctx && !this.done && this.ctx.state === "suspended" && this.wantsPlay) this.ctx.resume();
  },
  wantsPlay: false,
};
["pointerdown", "keydown", "touchstart"].forEach((ev) =>
  document.addEventListener(ev, () => chiptune.nudge())
);

// ---- The song file player ----
const birthdaySong = new Audio();
birthdaySong.preload = "auto";
birthdaySong.volume = 0.8; // 0.0 - 1.0
birthdaySong.loop = false; // true = repeat until paused
let songPlayer = birthdaySong; // switches to `chiptune` if no file can be played

let musicBtn = document.getElementById("musicBtn");
if (!musicBtn) {
  // older index.html without the button: create it here
  musicBtn = document.createElement("button");
  musicBtn.id = "musicBtn";
  musicBtn.type = "button";
  musicBtn.hidden = true;
  musicBtn.style.cssText =
    "position:fixed;left:20px;bottom:20px;width:56px;height:56px;padding:0;" +
    "border:4px solid #333;background-color:#bde0fe;box-shadow:4px 4px 0 #333;font-size:26px;cursor:pointer;";
  document.body.appendChild(musicBtn);
}
musicBtn.style.zIndex = "110"; // stay clickable above the letter overlay
let songRequested = false;
let songFailed = false;
let attentionAnim = null;

function setSongStatus(text) {
  if (debugUI) debugUI.song.textContent = `song     : ${text}`;
}

function updateMusicBtn() {
  const playing = !songPlayer.paused;
  musicBtn.textContent = songFailed ? "⚠️" : playing ? "🔊" : "🔇";
  const label = songFailed ? "Song unavailable" : playing ? "Pause music" : "Play music";
  musicBtn.setAttribute("aria-label", label);
  musicBtn.title = label;
  if (songFailed && !debugUI) musicBtn.hidden = true; // fail quietly for the birthday person
  if (playing && attentionAnim) {
    attentionAnim.cancel();
    attentionAnim = null;
  }
}
chiptune.onchange = updateMusicBtn;

// Makes the button bounce when the browser blocked autoplay, so it's obvious what to tap
function pulseMusicBtn() {
  if (attentionAnim || !musicBtn.animate) return;
  attentionAnim = musicBtn.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }],
    { duration: 900, iterations: Infinity }
  );
}

// When a file fails, find out WHY: missing (404), empty, or a format the browser can't play
async function diagnoseSong(src) {
  try {
    const res = await fetch(src, { headers: { Range: "bytes=0-15" } });
    const type = res.headers.get("content-type") || "unknown";
    if (!res.ok) return `HTTP ${res.status}: not found`;
    const bytes = new Uint8Array((await res.arrayBuffer()).slice(0, 12));
    if (bytes.length === 0) return "the file is EMPTY (0 bytes)";
    const ascii = String.fromCharCode(...bytes);
    let kind = "an unknown format";
    if (ascii.startsWith("ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) kind = "MP3";
    else if (ascii.startsWith("RIFF")) kind = "WAV";
    else if (ascii.startsWith("OggS")) kind = "OGG";
    else if (ascii.startsWith("fLaC")) kind = "FLAC";
    else if (ascii.slice(4, 8) === "ftyp") kind = "MP4/M4A (AAC)";
    else if (bytes[0] === 0x1a && bytes[1] === 0x45) kind = "WebM/MKV";
    else if (ascii.trimStart().startsWith("<")) kind = "a web page (HTML), not audio";
    return `HTTP ${res.status}, server says "${type}", content looks like: ${kind}`;
  } catch (e) {
    return `could not fetch (${e.message}). Open the page via http://localhost, not file://`;
  }
}

birthdaySong.addEventListener("loadstart", () => setSongStatus(`loading ${songLabel(SONG_SRC)}...`));
birthdaySong.addEventListener("canplaythrough", () => setSongStatus(`loaded ${songLabel(SONG_SRC)} OK`));
birthdaySong.addEventListener("error", () => {
  // 1) try the next file format
  if (songIndex < SONG_CANDIDATES.length - 1) {
    songIndex++;
    SONG_SRC = SONG_CANDIDATES[songIndex];
    setSongStatus(`previous one failed, trying ${songLabel(SONG_SRC)}...`);
    birthdaySong.src = SONG_SRC;
    if (songRequested) birthdaySong.play().catch(() => {});
    return;
  }
  // 2) nothing played: report why, then fall back
  console.error(
    "Could not play any song file. Tried: " + SONG_CANDIDATES.map(songLabel).join(", ") +
      ". If your file exists, your browser may not support its format: add a song.ogg too."
  );
  Promise.all(SONG_CANDIDATES.map((src) => diagnoseSong(src).then((why) => `${songLabel(src)} -> ${why}`))).then(
    (lines) => {
      console.error("Song file check:\n" + lines.join("\n"));
      setSongStatus(
        "NO file could be played" +
          (USE_CHIPTUNE_FALLBACK ? " (using built-in 8-bit song)" : "") +
          "\n          " + lines.join("\n          ")
      );
    }
  );
  if (USE_CHIPTUNE_FALLBACK) {
    songPlayer = chiptune;
    if (songRequested) playSong();
  } else {
    songFailed = true;
  }
  updateMusicBtn();
});
["play", "pause", "ended"].forEach((ev) =>
  birthdaySong.addEventListener(ev, updateMusicBtn)
);
birthdaySong.src = SONG_SRC; // set last, after the listeners exist
if (debugUI) {
  musicBtn.hidden = false; // click it to test the song right away
  updateMusicBtn();
}

function playSong() {
  songRequested = true;
  musicBtn.hidden = false;
  chiptune.wantsPlay = songPlayer === chiptune;
  Promise.resolve(songPlayer.play()).catch((err) => {
    // Browsers block sound until the visitor has clicked/tapped the page
    console.warn("Song could not start automatically:", err);
    if (err.name === "NotAllowedError") {
      setSongStatus(`blocked (${err.name}) - tap the speaker button`);
      pulseMusicBtn();
    }
  });
  if (songPlayer === chiptune) {
    setTimeout(() => {
      if (songPlayer.paused && !songPlayer.ended) pulseMusicBtn();
    }, 400);
  }
  updateMusicBtn();
}

musicBtn.addEventListener("click", () => {
  if (songPlayer.paused) {
    chiptune.wantsPlay = songPlayer === chiptune;
    Promise.resolve(songPlayer.play()).catch((err) => console.warn("Song error:", err));
  } else {
    chiptune.wantsPlay = false;
    songPlayer.pause();
  }
});

// "Unlock" audio on the visitor's first click / key / touch, so the song is
// allowed to start later when the candles are blown (that moment isn't a click).
const unlockEvents = ["pointerdown", "keydown", "touchstart"];
function unlockSong() {
  unlockEvents.forEach((ev) => document.removeEventListener(ev, unlockSong));
  if (candlesBlown || songRequested || songPlayer !== birthdaySong) return;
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
  "The year’s almost over, and somehow you've made the last part of it feel lighter than it should",
  "I don’t say it out loud, so I’m putting it here in pixels: I've been thinking about you more than I thought I would.",
  "I hope the next year is good to you. more moments that make you happy.",
  "And if I'm one of the reasons you feel happy... I wouldn't mind at all.",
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
  if (songRequested && songPlayer.paused && !songPlayer.ended) playSong();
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
