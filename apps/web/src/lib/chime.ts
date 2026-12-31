import { readStored, writeStored } from "@/lib/storage";

const CHIME_STORAGE_KEY = "oriel.chime";

export function chimeIsOn(): boolean {
  return readStored(CHIME_STORAGE_KEY) !== "off";
}

export function setChime(on: boolean): void {
  writeStored(CHIME_STORAGE_KEY, on ? "on" : "off");
}

// Two soft notes a fifth apart, shaped so they fade rather than stop. It is synthesised rather
// than loaded because a sound file would be the only asset the client fetches at runtime, and
// the ring only ever needs this one noise.
export function chime(): void {
  if (!chimeIsOn()) {
    return;
  }
  if (typeof window.AudioContext === "undefined") {
    return;
  }
  try {
    const context = new window.AudioContext();
    const gain = context.createGain();
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(0.08, context.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.6);
    const notes = [
      { frequency: 587.33, delay: 0 },
      { frequency: 880, delay: 0.16 },
    ];
    for (const { frequency, delay } of notes) {
      const tone = context.createOscillator();
      tone.type = "sine";
      tone.frequency.value = frequency;
      tone.connect(gain);
      tone.start(context.currentTime + delay);
      tone.stop(context.currentTime + 1.8);
    }
    window.setTimeout(() => void context.close(), 2200);
  } catch {
    // A browser that refuses to make a sound is not a reason for the session to stop working.
  }
}
