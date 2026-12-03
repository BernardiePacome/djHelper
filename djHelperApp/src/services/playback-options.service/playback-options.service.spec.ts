import { describe, expect, it } from 'vitest';
import { PlaybackOptionsService } from './playback-options.service';

describe('PlaybackOptionsService', () => {
  it('converts the master slider to logarithmic gain with a true mute', () => {
    const service = new PlaybackOptionsService();
    expect(service.masterGain()).toBe(1);
    service.masterVolume.set(50);
    expect(service.masterGain()).toBeCloseTo(0.1);
    service.masterVolume.set(0);
    expect(service.masterGain()).toBe(0);
  });

  it('recomputes crossfade milliseconds when the duration changes', () => {
    const service = new PlaybackOptionsService();

    expect(service.crossfadeMs()).toBe(2000);
    service.crossfadeDuration.set(4);
    expect(service.crossfadeMs()).toBe(4000);
  });
});
