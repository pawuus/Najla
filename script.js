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
async function startMicDetection() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });
    const audioContext = new (window.AudioContext ||
      window.webkitAudioContext)();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;

    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    let blown = false;

    function detectBlow() {
      analyser.getByteFrequencyData(dataArray);

      let highFreqSum = 0;
      let lowFreqSum = 0;

      const midpoint = dataArray.length / 2;

      for (let i = 0; i < dataArray.length; i++) {
        if (i < midpoint) {
          lowFreqSum += dataArray[i];
        } else {
          highFreqSum += dataArray[i];
        }
      }

      const highAvg = highFreqSum / (dataArray.length / 2);
      const lowAvg = lowFreqSum / (dataArray.length / 2);

      const ratio = highAvg / (lowAvg + 1);

      const BLOW_RATIO_THRESHOLD = 0.5;

      if (ratio > BLOW_RATIO_THRESHOLD && !blown) {
        blown = true;
        blowOutCandles();
      }

      requestAnimationFrame(detectBlow);
    }

    detectBlow();
  } catch (err) {
    console.error("Mic access error:", err);
  }
}

function blowOutCandles() {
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

// === Birthday song ===
// 🎵 Put your audio file next to index.html and set its name here (mp3 / ogg / wav).
const SONG_SRC = "song.mp3";
const birthdaySong = new Audio(SONG_SRC);
birthdaySong.volume = 0.8; // 0.0 - 1.0
birthdaySong.loop = false; // true = repeat until paused

const musicBtn = document.getElementById("musicBtn");
let songRequested = false;

function updateMusicBtn() {
  const playing = !birthdaySong.paused;
  musicBtn.textContent = playing ? "🔊" : "🔇";
  musicBtn.setAttribute("aria-label", playing ? "Pause music" : "Play music");
}

function playSong() {
  songRequested = true;
  birthdaySong
    .play()
    .catch((err) => {
      // Browsers may block autoplay with sound; the button / envelope click retries
      console.warn("Song could not start automatically:", err);
    })
    .finally(() => {
      musicBtn.hidden = false;
      updateMusicBtn();
    });
}

["play", "pause", "ended"].forEach((ev) =>
  birthdaySong.addEventListener(ev, updateMusicBtn)
);
musicBtn.addEventListener("click", () => {
  if (birthdaySong.paused) {
    birthdaySong.play().catch((err) => console.warn("Song error:", err));
  } else {
    birthdaySong.pause();
  }
});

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
