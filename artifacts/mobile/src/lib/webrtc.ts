import { mediaDevices, registerGlobals } from 'react-native-webrtc';
import { requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';

// The web's live-call engine (lib/live-call.ts) uses the browser's RTCPeerConnection and MediaStream.
// react-native-webrtc provides the same objects; registering them as globals lets the engine run unchanged.
// Import this module before live-call.
registerGlobals();

/** The phone's stand-in for the web page's <audio> element: react-native-webrtc plays the remote voice by itself. */
export const nativeVoice = { srcObject: null as unknown, play: () => Promise.resolve(), pause: () => {} };

/** The web's openMic, for a phone: asks for the microphone and routes the voice to the loudspeaker. */
export async function openPhoneMic() {
  const permission = await requestRecordingPermissionsAsync();
  if (!permission.granted) throw new Error('Microphone access is blocked. Allow it for Adhyayaan in your phone settings, then try again.');
  // shortcut: loudspeaker routing via expo-audio is untested on a real handset (the emulator has one output);
  // if Adhya plays from the earpiece, add react-native-incall-manager and call setSpeakerphoneOn.
  await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldRouteThroughEarpiece: false }).catch(() => {});
  try {
    return await mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as never });
  } catch {
    throw new Error('The microphone could not be opened. Close any app that is using it, then try again.');
  }
}
