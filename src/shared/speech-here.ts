// Speech written down on this PC: what the window shows of it (src/main/speech/ does the work).

/** Its id where a connection's would be, in Settings › AI › Transcription. */
export const SPEECH_HERE = 'this-pc';
export const SPEECH_HERE_MODEL = 'parakeet-tdt-ctc-110m-en';

export interface SpeechHereView {
  /** none: not fetched yet; fetching: on its way; ready: on this PC. */
  state: 'none' | 'fetching' | 'ready';
  /** All of it, and how much is here, in bytes. */
  size: number;
  have: number;
  /** What went wrong with the last try, in plain words. */
  problem?: string;
}

/** "136 MB". */
export const megabytes = (bytes: number): string => `${Math.round(bytes / 1e6)} MB`;
