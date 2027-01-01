// Runs the jeep's sound (jeepsound.ts) on the browser's audio thread.
import { JeepSound } from './jeepsound';

// (what the audio thread has that the page doesn't; TypeScript's DOM library leaves it out)
declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, ctor: new (o: { processorOptions?: { phone?: boolean } }) => AudioWorkletProcessor): void;

registerProcessor('jeep', class extends AudioWorkletProcessor {
  private jeep: JeepSound;
  constructor(o: { processorOptions?: { phone?: boolean } }) {
    super();
    this.jeep = new JeepSound(sampleRate, !!o.processorOptions?.phone);
    this.port.onmessage = (e: MessageEvent<Float32Array>) => this.jeep.set(e.data);
  }
  process(_in: Float32Array[][], out: Float32Array[][]) {
    const [l, r] = out[0];
    this.jeep.render(l, r ?? l);
    return true;
  }
});
