import { Component, inject } from '@angular/core';
import { PlaybackOptionsService } from '../../services/playback-options.service/playback-options.service';

@Component({
  selector: 'app-options-panel',
  standalone: true,
  templateUrl: './options-panel.html',
  styleUrl: './options-panel.scss',
})
export class OptionsPanel {
  protected readonly playbackOptionsService = inject(PlaybackOptionsService);

  protected onMasterVolumeInput(event: Event): void {
    this.playbackOptionsService.masterVolume.set(Number((event.target as HTMLInputElement).value));
  }

  protected onCrossfadeDurationInput(event: Event): void {
    this.playbackOptionsService.crossfadeDuration.set(
      Number((event.target as HTMLInputElement).value),
    );
  }

  protected onPlaylistOutputTextChange(event: Event): void {
    this.playbackOptionsService.showPlaylistOutputText.set(
      (event.target as HTMLInputElement).checked,
    );
  }

  protected onPlaylistInputFieldChange(event: Event): void {
    this.playbackOptionsService.showPlaylistInputField.set(
      (event.target as HTMLInputElement).checked,
    );
  }
}
