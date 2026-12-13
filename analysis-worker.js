import {analyzeMelody, estimateChords} from './audio-analysis.js';

onmessage = ({data}) => {
  try {
    const fn = data.mode === 'chords' ? estimateChords : analyzeMelody;
    const onProgress = p => postMessage({progress: p});
    const result =
      data.mode === 'chords'
        ? fn(data.samples, data.sampleRate, data.options.bpm, onProgress)
        : fn(data.samples, data.sampleRate, data.options, onProgress);
    postMessage({result});
  } catch (e) {
    postMessage({error: e.message});
  }
};
