import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { nback } from './engines';

// The web's bundled letter clips (natural voice), played natively. One preloaded player per letter keeps each trial on time.
const CLIPS: Record<nback.Letter, number> = {
  C: require('../../../../adhyayaan/src/lib/nback/audio/C.wav'),
  H: require('../../../../adhyayaan/src/lib/nback/audio/H.wav'),
  K: require('../../../../adhyayaan/src/lib/nback/audio/K.wav'),
  L: require('../../../../adhyayaan/src/lib/nback/audio/L.wav'),
  Q: require('../../../../adhyayaan/src/lib/nback/audio/Q.wav'),
  R: require('../../../../adhyayaan/src/lib/nback/audio/R.wav'),
  S: require('../../../../adhyayaan/src/lib/nback/audio/S.wav'),
  T: require('../../../../adhyayaan/src/lib/nback/audio/T.wav'),
};

let players: Map<string, AudioPlayer> | null = null;
let playing: AudioPlayer | null = null;

/** Loads the eight clips once. Plays in silent mode too: the letters are the game. */
export function prepareVoice() {
  if (players) return;
  void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  players = new Map(nback.LETTERS.map((l) => [l, createAudioPlayer(CLIPS[l])]));
}

export function sayLetter(letter: string, volume: number) {
  prepareVoice();
  stopVoice();
  const p = players!.get(letter);
  if (!p) return;
  p.volume = Math.max(0, Math.min(1, volume));
  void p.seekTo(0).then(() => p.play(), () => p.play());
  playing = p;
}

export function stopVoice() {
  playing?.pause();
  playing = null;
}

export function releaseVoice() {
  stopVoice();
  players?.forEach((p) => p.remove());
  players = null;
}
