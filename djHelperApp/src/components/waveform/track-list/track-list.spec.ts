import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { TrackList } from './track-list';

describe('TrackList transition highlighting', () => {
  it('keeps the outgoing track separate from the current track until the transition ends', () => {
    const fixture = TestBed.createComponent(TrackList);
    fixture.componentRef.setInput('tracks', [
      { artist: 'First', title: 'One', playTime: '00:10' },
      { artist: 'Second', title: 'Two', playTime: '00:30' },
    ]);
    fixture.componentRef.setInput('seekableMarkers', [
      { artist: 'Second', title: 'Two', time: 30 },
      { artist: 'First', title: 'One', time: 10 },
    ]);
    fixture.componentRef.setInput('isPlaying', true);
    fixture.componentRef.setInput('currentTime', 20);
    fixture.componentRef.setInput('exitingTrackTime', 20);
    fixture.detectChanges();

    expect(fixture.componentInstance.activeTrackIndex()).toBe(0);
    expect(fixture.componentInstance.exitingTrackIndex()).toBe(0);

    fixture.componentRef.setInput('currentTime', 30);
    fixture.detectChanges();
    expect(fixture.componentInstance.activeTrackIndex()).toBe(1);
    expect(fixture.componentInstance.exitingTrackIndex()).toBe(0);

    fixture.componentRef.setInput('exitingTrackTime', null);
    fixture.detectChanges();
    expect(fixture.componentInstance.exitingTrackIndex()).toBe(-1);
  });

  describe('TrackList seeking', () => {
    it('does not request a transition to the currently playing track', () => {
      const fixture = TestBed.createComponent(TrackList);
      const tracks = [
        { artist: 'First', title: 'One', playTime: '00:10' },
        { artist: 'Second', title: 'Two', playTime: '00:30' },
      ];
      fixture.componentRef.setInput('tracks', tracks);
      fixture.componentRef.setInput('seekableMarkers', [
        { artist: 'First', title: 'One', time: 10 },
        { artist: 'Second', title: 'Two', time: 30 },
      ]);
      fixture.componentRef.setInput('currentTime', 20);
      fixture.componentRef.setInput('isPlaying', true);
      fixture.detectChanges();
      const seek = vi.fn();
      fixture.componentInstance.seekRequested.subscribe(seek);

      fixture.componentInstance.seekToTrack(tracks[0]);
      expect(seek).not.toHaveBeenCalled();

      fixture.componentInstance.seekToTrack(tracks[1]);
      expect(seek).toHaveBeenCalledOnce();
      expect(seek).toHaveBeenCalledWith(30);

      fixture.componentRef.setInput('isPlaying', false);
      fixture.detectChanges();
      fixture.componentInstance.seekToTrack(tracks[0]);
      expect(seek).toHaveBeenLastCalledWith(10);
      expect(seek).toHaveBeenCalledTimes(2);
    });
  });

  it('does not highlight an outgoing track before the first marker', () => {
    const fixture = TestBed.createComponent(TrackList);
    fixture.componentRef.setInput('tracks', [{ artist: 'First', title: 'One', playTime: '00:10' }]);
    fixture.componentRef.setInput('seekableMarkers', [{ artist: 'First', title: 'One', time: 10 }]);
    fixture.componentRef.setInput('exitingTrackTime', 5);
    fixture.detectChanges();

    expect(fixture.componentInstance.exitingTrackIndex()).toBe(-1);
  });
});
