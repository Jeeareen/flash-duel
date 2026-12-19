// Audio manager: uses real MP3 files in frontend/public/ for BGM, shot, and jam,
// plus a subtle Web Audio chime on DRAW! signal. Respects the header Mute toggle.

let audioCtx: AudioContext | null = null;
let isMuted = false;

let bgmAudio: HTMLAudioElement | null = null;
let bgmWanted = false;
let shotAudio: HTMLAudioElement | null = null;
let jamAudio: HTMLAudioElement | null = null;
let chamberAudio: HTMLAudioElement | null = null;
let cockingAudio: HTMLAudioElement | null = null;

function ensureAudioElements() {
  if (typeof window === "undefined") return;
  if (!bgmAudio) {
    bgmAudio = new Audio("/bgm.mp3");
    bgmAudio.loop = true;
    bgmAudio.volume = 0.35;
    bgmAudio.addEventListener(
      "error",
      () => {
        if (bgmAudio && bgmAudio.src.endsWith("/bgm.mp3")) {
          bgmAudio.src = "/bgm-mp3";
          if (bgmWanted && !isMuted) {
            bgmAudio.play().catch(() => {});
          }
        }
      },
      { once: true }
    );
  }
  if (!shotAudio) {
    shotAudio = new Audio("/shot.mp3");
    shotAudio.volume = 0.85;
  }
  if (!jamAudio) {
    jamAudio = new Audio("/jam.mp3");
    jamAudio.volume = 0.85;
  }
  if (!chamberAudio) {
    chamberAudio = new Audio("/chamber.mp3");
    chamberAudio.volume = 0.8;
  }
  if (!cockingAudio) {
    cockingAudio = new Audio("/cocking.mp3");
    cockingAudio.volume = 0.85;
  }
}

export function setSoundMuted(muted: boolean) {
  isMuted = muted;
  if (bgmAudio) {
    if (muted) {
      bgmAudio.pause();
    } else if (bgmWanted) {
      bgmAudio.play().catch(() => {});
    }
  }
}

export function getSoundMuted(): boolean {
  return isMuted;
}

/** Start looping match BGM (call when match is Active and on user interactions). */
export function startMatchBgm() {
  bgmWanted = true;
  ensureAudioElements();
  if (!isMuted && bgmAudio && bgmAudio.paused) {
    bgmAudio.play().catch(() => {});
  }
}

/** Stop match BGM (call when match ends or leaving arena). */
export function stopMatchBgm() {
  bgmWanted = false;
  if (bgmAudio) {
    bgmAudio.pause();
    bgmAudio.currentTime = 0;
  }
}

/** Play revolver shot SFX (/shot.mp3). */
export function playGunshot() {
  if (isMuted) return;
  ensureAudioElements();
  if (!shotAudio) return;
  shotAudio.currentTime = 0;
  shotAudio.play().catch(() => {});
}

/** Play gun jam SFX (/jam.mp3) on early fire / foul. */
export function playFoulBuzzer() {
  if (isMuted) return;
  ensureAudioElements();
  if (!jamAudio) return;
  jamAudio.currentTime = 0;
  jamAudio.play().catch(() => {});
}

function getCtx(): AudioContext | null {
  if (isMuted || typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Sharp high-noon bell chime on DRAW! signal. */
export function playDrawBell() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const partials = [
    { freq: 880, amp: 0.22, decay: 0.6 },
    { freq: 1320, amp: 0.12, decay: 0.45 },
  ];

  for (const p of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(p.freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(p.amp, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + p.decay);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.decay + 0.02);
  }
}

/** Play revolver chamber spin (/chamber.mp3) followed immediately by hammer cocking (/cocking.mp3) on Ready Up. */
export function playReadySequence() {
  if (isMuted) return;
  ensureAudioElements();
  if (!chamberAudio || !cockingAudio) return;

  chamberAudio.pause();
  cockingAudio.pause();
  chamberAudio.currentTime = 0;
  cockingAudio.currentTime = 0;

  chamberAudio.onended = () => {
    if (!isMuted && cockingAudio) {
      cockingAudio.currentTime = 0;
      cockingAudio.play().catch(() => {});
    }
  };
  chamberAudio.play().catch(() => {});
}

// Kept as no-ops so existing imports stay clean
export function playReadyTick() {}
export function playVictoryFanfare() {}
