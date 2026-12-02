/* An analyser in the chain (Spectrum, Tuner): the sound passes as it is, input → output, and the
 * panel listens to it from the monitor. No processor: it costs nothing to the audio thread. */
import type { EffectSettings } from '../model/device';
import type { AudioGraph, AudioNodeLike, GainNodeLike } from './audio-graph';
import type { Effect, EffectMonitor } from './effect-chain';

export class ListeningEffect implements Effect {
  readonly type: string;
  readonly input: GainNodeLike;
  readonly output: GainNodeLike;
  readonly monitor: EffectMonitor;

  constructor(graph: AudioGraph, settings: EffectSettings) {
    this.type = settings.type;
    this.input = graph.createGain();
    this.output = graph.createGain();
    this.input.connect(this.output);
    // the chain only disconnects the output: the input's links (to the panel's analysers) stay
    const heard: AudioNodeLike = this.input;
    this.monitor = { pre: heard, post: heard };
  }

  update(): void {
    // Intentionally no-op: the parameters only change what the panel shows.
  }

  setTempo(): void {
    // Intentionally no-op: nothing here follows the tempo.
  }

  dispose(): void {
    this.input.disconnect();
    this.output.disconnect();
  }
}
