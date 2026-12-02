import { SetTrack } from '../../interfaces/set-track';

export function parsePlaylistText(text: string): SetTrack[] | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0) {
    return null;
  }

  const tracks: SetTrack[] = [];
  for (const line of lines) {
    const match = line.match(/^\s*\d+:\s*(.+?)\s+-\s+(.+)\s+-\s+(\d+:\d{2}(?::\d{2})?)\s*$/);
    if (!match) {
      return null;
    }

    const [, artist, title, time] = match;
    if (!artist.trim() || !title.trim()) {
      return null;
    }
    const parts = time.split(':').map(Number);
    if (parts[parts.length - 1] >= 60 || (parts.length === 3 && parts[1] >= 60)) {
      return null;
    }
    const seconds =
      parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (!Number.isSafeInteger(seconds)) {
      return null;
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    tracks.push({
      artist: artist.trim(),
      title: title.trim(),
      playTime: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`,
    });
  }
  return tracks;
}

export function playlistTracksToCue(tracks: SetTrack[]): string {
  return tracks
    .map(
      (track, index) =>
        `TRACK ${String(index + 1).padStart(2, '0')} AUDIO\n  TITLE "${track.title}"\n  PERFORMER "${track.artist}"\n  INDEX 01 ${track.playTime}`,
    )
    .join('\n');
}
