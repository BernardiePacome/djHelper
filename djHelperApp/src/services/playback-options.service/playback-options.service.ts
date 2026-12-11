import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class PlaybackOptionsService {
  public readonly waveformColors = [
    { name: 'Cyan blue', value: '#00d0ff' },
    { name: 'Magenta', value: '#ff00fb' },
    { name: 'Orange', value: '#ff8c1a' },
  ] as const;
  public readonly waveformColor = signal<string>('#ff00fb');
  public readonly maxCrossfadeDuration = 10;
  public readonly crossfadeDuration = signal(2);
  public readonly masterVolume = signal(100);
  // Slider values above zero cover -40 dB to 0 dB; zero is silence.
  public readonly masterGain = computed(() =>
    this.masterVolume() === 0 ? 0 : 10 ** ((this.masterVolume() - 100) / 50),
  );
  public readonly showPlaylistOutputText = signal(false);
  public readonly showPlaylistInputField = signal(false);
  public readonly crossfadeMs = computed(() => this.crossfadeDuration() * 1000);
}
