/**
 * Point-of-sale payment alerts. Browsers only play sound from an AudioContext created or
 * resumed during a tap, so the terminal unlocks one when the cashier taps "Charge" and
 * plays the chime from it later, when the payment is verified.
 */

type AudioContextCtor = typeof AudioContext;

export function unlockAudio(existing: AudioContext | null): AudioContext | null {
  if (typeof window === "undefined") return existing;
  try {
    const Ctor: AudioContextCtor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    const ctx = existing ?? (Ctor ? new Ctor() : null);
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return existing;
  }
}

/** A short rising two-note chime (E5 then A5), like a till. */
export function playPaidChime(ctx: AudioContext | null): void {
  if (!ctx) return;
  try {
    const start = ctx.currentTime + 0.02;
    for (const [i, freq] of [659.25, 880].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + i * 0.16;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  } catch {
    // Sound is a courtesy: the screen still shows the payment.
  }
}

export function vibratePaid(): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate([90, 60, 160]);
}
