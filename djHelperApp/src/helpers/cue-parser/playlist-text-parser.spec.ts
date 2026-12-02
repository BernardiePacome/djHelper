import { describe, expect, it } from 'vitest';
import { parseCueTracks } from './cue-parser';
import { parsePlaylistText, playlistTracksToCue } from './playlist-text-parser';

describe('parsePlaylistText', () => {
  it('converts formatted playlist output to cue tracks, including long times and hyphenated titles', () => {
    const tracks = parsePlaylistText(
      '1: Artist - Original - Remix - 03:12\r\n2: Other - Track - 65:04',
    )!;
    expect(tracks).toEqual([
      { artist: 'Artist', title: 'Original - Remix', playTime: '00:03:12' },
      { artist: 'Other', title: 'Track', playTime: '01:05:04' },
    ]);
    expect(parseCueTracks(playlistTracksToCue(tracks))).toEqual(tracks);
  });

  it('rejects malformed or partial playlists instead of silently dropping tracks', () => {
    expect(parsePlaylistText('1: Artist - Title - 03:12\ninvalid')).toBeNull();
    expect(parsePlaylistText('1: Artist - Title - 03:99')).toBeNull();
    expect(parsePlaylistText('1: Artist -    - 03:12')).toBeNull();
    expect(parsePlaylistText('  \n')).toBeNull();
  });
});
