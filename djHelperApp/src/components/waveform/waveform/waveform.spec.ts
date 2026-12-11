import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ElementRef } from '@angular/core';
import { PlaybackOptionsService } from '../../../services/playback-options.service/playback-options.service';
import { Waveform } from './waveform';
import { CueMarker } from '../../../interfaces/set-track';

class MockOfflineAudioContext {
  public decodeAudioData = vi.fn(async () => ({
    duration: 60,
    getChannelData: () => Float32Array.from([0, 0.5, -1, 0]),
  }));
}

describe('Waveform', () => {
  const markers: CueMarker[] = [
    { time: 10, artist: 'Artist One', title: 'Track One' },
    { time: 30, artist: 'Artist Two', title: 'Track Two' },
    { time: 50, artist: 'Artist Three', title: 'Track Three' },
  ];

  let createObjectURLDescriptor: PropertyDescriptor | undefined;
  let revokeObjectURLDescriptor: PropertyDescriptor | undefined;

  beforeEach(async () => {
    createObjectURLDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:test-audio'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal('OfflineAudioContext', MockOfflineAudioContext);

    await TestBed.configureTestingModule({
      imports: [Waveform],
    }).compileComponents();
    TestBed.inject(PlaybackOptionsService).crossfadeDuration.set(0.2);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (createObjectURLDescriptor) {
      Object.defineProperty(URL, 'createObjectURL', createObjectURLDescriptor);
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL');
    }
    if (revokeObjectURLDescriptor) {
      Object.defineProperty(URL, 'revokeObjectURL', revokeObjectURLDescriptor);
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  async function createWaveform() {
    const file = new File(['audio data'], 'set.wav');
    Object.defineProperty(file, 'arrayBuffer', {
      value: vi.fn().mockResolvedValue(new ArrayBuffer(4)),
    });
    const fixture = TestBed.createComponent(Waveform);
    fixture.componentRef.setInput('file', file);
    fixture.componentRef.setInput('trackMarkers', markers);
    fixture.detectChanges();
    await settle(fixture);
    return fixture;
  }

  // Lets the asynchronous waveform load finish; whenStable alone does not cover every awaited step.
  async function settle(fixture: ComponentFixture<Waveform>) {
    await fixture.whenStable();
    for (let attempt = 0; attempt < 20 && fixture.componentInstance.isLoading(); attempt++) {
      await Promise.resolve();
    }
  }

  function createAudio(options: { paused: boolean; duration: number; currentTime: number }) {
    const audio = document.createElement('audio');
    Object.defineProperties(audio, {
      paused: { configurable: true, value: options.paused },
      duration: { configurable: true, value: options.duration },
      currentTime: { configurable: true, writable: true, value: options.currentTime },
      ended: { configurable: true, value: false },
      play: { configurable: true, value: vi.fn().mockResolvedValue(undefined) },
      pause: { configurable: true, value: vi.fn() },
    });
    return audio;
  }

  it('reports an analysis failure without replacing the current player', async () => {
    const fixture = await createWaveform();
    const source = fixture.componentInstance.audioSource();
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData = vi.fn().mockRejectedValue(new Error('Invalid audio'));
      },
    );
    const file = new File(['broken'], 'broken.wav');
    Object.defineProperty(file, 'arrayBuffer', {
      value: vi.fn().mockResolvedValue(new ArrayBuffer(4)),
    });
    fixture.componentRef.setInput('file', file);
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(fixture.componentInstance.errorMessage()).toContain('Invalid audio'),
    );
    expect(fixture.componentInstance.audioSource()).toBe(source);
    expect(fixture.componentInstance.isLoading()).toBe(false);
  });

  describe('server waveform cache', () => {
    const cacheId = '11111111-1111-4111-8111-111111111111';

    it('uses the cached waveform instead of analyzing the file', async () => {
      const cached = { peaks: [0.1, 0.9], duration: 42 };
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(cached)));
      vi.stubGlobal('fetch', fetchMock);
      const audioContext = vi.fn();
      vi.stubGlobal('OfflineAudioContext', audioContext);

      const fixture = TestBed.createComponent(Waveform);
      fixture.componentRef.setInput('file', new File(['audio data'], 'set.wav'));
      fixture.componentRef.setInput('cacheFileId', cacheId);
      fixture.detectChanges();
      await settle(fixture);

      expect(fetchMock).toHaveBeenCalledWith(`/api/files/${cacheId}/waveform`);
      expect(fixture.componentInstance.duration()).toBe(42);
      expect(fixture.componentInstance.peaks()).toEqual([0.1, 0.9]);
      expect(audioContext).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('analyzes and uploads the waveform when the server has none', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValue(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchMock);
      const file = new File(['audio data'], 'set.wav');
      Object.defineProperty(file, 'arrayBuffer', {
        value: vi.fn().mockResolvedValue(new ArrayBuffer(4)),
      });

      const fixture = TestBed.createComponent(Waveform);
      fixture.componentRef.setInput('file', file);
      fixture.componentRef.setInput('cacheFileId', cacheId);
      fixture.detectChanges();
      await settle(fixture);

      expect(fixture.componentInstance.duration()).toBe(60);
      const upload = fetchMock.mock.calls[1];
      expect(upload[0]).toBe(`/api/files/${cacheId}/waveform`);
      expect(upload[1].method).toBe('PUT');
      expect(JSON.parse(upload[1].body)).toMatchObject({ duration: 60 });
    });

    it('uploads an already analyzed waveform once its set is saved', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchMock);
      const fixture = await createWaveform();

      fixture.componentRef.setInput('cacheFileId', cacheId);
      fixture.detectChanges();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock.mock.calls[0][1].method).toBe('PUT');
    });
  });

  it('updates the current time from the audio player', async () => {
    const component = (await createWaveform()).componentInstance;

    component.onAudioTimeUpdate(createAudio({ paused: true, duration: 60, currentTime: 17 }));

    expect(component.currentTime()).toBe(17);
    expect(component.formattedCurrentTime()).toBe('0:00:17');
  });

  it('starts and pauses audio playback', async () => {
    const component = (await createWaveform()).componentInstance;
    const pausedAudio = createAudio({ paused: true, duration: 60, currentTime: 0 });

    await component.togglePlayback(pausedAudio);

    expect(pausedAudio.play).toHaveBeenCalledOnce();
    expect(component.playbackError()).toBe('');

    const playingAudio = createAudio({ paused: false, duration: 60, currentTime: 0 });
    await component.togglePlayback(playingAudio);

    expect(playingAudio.pause).toHaveBeenCalledOnce();
  });

  it('reports playback failures', async () => {
    const component = (await createWaveform()).componentInstance;
    const audio = createAudio({ paused: true, duration: 60, currentTime: 0 });
    Object.defineProperty(audio, 'play', {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error('blocked')),
    });

    await component.togglePlayback(audio);

    expect(component.playbackError()).toBe('Unable to play audio: blocked');
  });

  it('stops playback when the audio element reports an error', async () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const fixture = await createWaveform();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const audio = createAudio({ paused: false, duration: 60, currentTime: 0 });
    component.onAudioPlay(audio);

    component.onAudioError();
    fixture.detectChanges();

    expect(component.isPlaying()).toBe(false);
    expect(component.playbackError()).toBe('Unable to play this audio file.');
  });

  it('updates playback state when playback starts, pauses, and ends', async () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    const cancelAnimationFrame = vi.fn();
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame);
    const component = (await createWaveform()).componentInstance;
    const audio = createAudio({ paused: false, duration: 60, currentTime: 12 });
    const playbackChanges: boolean[] = [];
    component.playbackStateChange.subscribe((isPlaying) => playbackChanges.push(isPlaying));

    component.onAudioPlay(audio);
    expect(component.isPlaying()).toBe(true);
    expect(component.currentTime()).toBe(12);

    component.onAudioPause();
    expect(component.isPlaying()).toBe(false);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);

    component.onAudioPlay(audio);
    component.onAudioEnded();
    expect(component.isPlaying()).toBe(false);
    expect(playbackChanges).toEqual([true, false, true, false]);
  });

  it('seeks to the clicked waveform position', async () => {
    const component = (await createWaveform()).componentInstance;
    const audio = createAudio({ paused: true, duration: 100, currentTime: 0 });
    const waveform = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.defineProperty(waveform, 'getBoundingClientRect', {
      value: () => ({ left: 10, width: 100 }),
    });
    const event = new MouseEvent('click', { clientX: 60 });
    Object.defineProperty(event, 'currentTarget', { value: waveform });

    component.seekAudio(event, audio);

    expect(audio.currentTime).toBe(50);
    expect(component.currentTime()).toBe(50);
  });

  it('skips to the nearest previous or next cue', async () => {
    const component = (await createWaveform()).componentInstance;
    component.duration.set(60);
    const audio = createAudio({ paused: true, duration: 60, currentTime: 20 });

    await component.skipToCue(audio, 'next');
    expect(audio.currentTime).toBe(30);

    await component.skipToCue(audio, 'previous');
    expect(audio.currentTime).toBe(8);
    expect(component.currentTime()).toBe(8);
  });

  it('fades out before seeking and then fades in over the configured transition duration', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      component.duration.set(60);
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });

      await component.skipToCue(audio, 'next');

      expect(audio.currentTime).toBe(20);
      expect(audio.volume).toBe(1);
      expect(component.exitingTrackTime()).toBe(20);

      vi.advanceTimersByTime(50);
      expect(audio.currentTime).toBe(20);
      expect(audio.volume).toBeCloseTo(0.5);

      vi.advanceTimersByTime(50);
      expect(audio.currentTime).toBe(30);
      expect(component.currentTime()).toBe(30);
      expect(audio.volume).toBe(0);
      expect(component.exitingTrackTime()).toBe(20);

      vi.advanceTimersByTime(50);
      expect(audio.volume).toBeCloseTo(0.5);

      vi.advanceTimersByTime(50);
      expect(audio.volume).toBe(1);
      expect(component.exitingTrackTime()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('transitions to a requested playlist time and replaces an earlier request', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });
      Object.defineProperty(component, 'audioPlayer', { value: () => new ElementRef(audio) });

      await component.seekToTime(30);
      vi.advanceTimersByTime(50);
      expect(audio.currentTime).toBe(20);
      expect(audio.volume).toBeCloseTo(0.5);

      await component.seekToTime(50);
      expect(component.exitingTrackTime()).toBe(20);
      vi.advanceTimersByTime(100);
      expect(audio.currentTime).toBe(50);
      expect(audio.volume).toBe(0);

      vi.advanceTimersByTime(50);
      expect(audio.volume).toBeCloseTo(0.5);
      vi.advanceTimersByTime(50);
      expect(audio.volume).toBe(1);
      expect(component.exitingTrackTime()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('seeks to a playlist time immediately when paused or the duration is zero', async () => {
    const component = (await createWaveform()).componentInstance;
    const audio = createAudio({ paused: true, duration: 60, currentTime: 20 });
    Object.defineProperty(component, 'audioPlayer', { value: () => new ElementRef(audio) });

    await component.seekToTime(30);
    expect(audio.currentTime).toBe(30);
    expect(component.exitingTrackTime()).toBeNull();

    Object.defineProperty(audio, 'paused', { configurable: true, value: false });
    TestBed.inject(PlaybackOptionsService).crossfadeDuration.set(0);
    await component.seekToTime(50);
    expect(audio.currentTime).toBe(50);
    expect(audio.volume).toBe(1);
    expect(component.exitingTrackTime()).toBeNull();
  });

  it('replaces an ongoing transition when another transition is pressed', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      component.duration.set(60);
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });

      await component.skipToCue(audio, 'next');
      vi.advanceTimersByTime(50);
      await component.skipToCue(audio, 'previous');

      expect(audio.currentTime).toBe(20);
      expect(audio.volume).toBeCloseTo(0.5);
      vi.advanceTimersByTime(100);
      expect(audio.currentTime).toBe(8);
      expect(audio.volume).toBe(0);

      vi.advanceTimersByTime(100);
      expect(audio.volume).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the pending destination for repeated next transitions', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });

      await component.skipToCue(audio, 'next');
      await component.skipToCue(audio, 'next');
      expect(component.hasNextCue()).toBe(false);
      vi.advanceTimersByTime(100);
      expect(audio.currentTime).toBe(50);

      vi.advanceTimersByTime(50);
      await component.skipToCue(audio, 'previous');
      expect(audio.currentTime).toBe(50);
      expect(component.exitingTrackTime()).toBe(50);
      vi.advanceTimersByTime(100);
      expect(audio.currentTime).toBe(28);
      vi.advanceTimersByTime(100);
      expect(audio.volume).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ends a transition when seeking directly on the waveform', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      component.duration.set(60);
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });
      await component.skipToCue(audio, 'next');
      vi.advanceTimersByTime(50);
      const waveform = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      Object.defineProperty(waveform, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 100 }),
      });
      const event = new MouseEvent('click', { clientX: 50 });
      Object.defineProperty(event, 'currentTarget', { value: waveform });

      component.seekAudio(event, audio);

      expect(component.exitingTrackTime()).toBeNull();
      expect(audio.currentTime).toBe(30);
      expect(audio.volume).toBe(1);
      vi.advanceTimersByTime(250);
      expect(audio.volume).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels a pending transition on pause and jumps immediately when duration is zero', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });

      await component.skipToCue(audio, 'next');
      vi.advanceTimersByTime(50);
      component.onAudioPause();
      expect(component.exitingTrackTime()).toBeNull();
      vi.advanceTimersByTime(200);
      expect(audio.currentTime).toBe(20);

      TestBed.inject(PlaybackOptionsService).crossfadeDuration.set(0);
      await component.skipToCue(audio, 'next');
      expect(audio.currentTime).toBe(30);
      expect(audio.volume).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('applies master volume during both halves of a transition', async () => {
    vi.useFakeTimers();
    try {
      const component = (await createWaveform()).componentInstance;
      const audio = createAudio({ paused: false, duration: 60, currentTime: 20 });
      await component.skipToCue(audio, 'next');

      TestBed.inject(PlaybackOptionsService).masterVolume.set(50);
      vi.advanceTimersByTime(50);
      expect(audio.volume).toBeCloseTo(0.05);

      vi.advanceTimersByTime(100);
      expect(audio.currentTime).toBe(30);
      expect(audio.volume).toBeCloseTo(0.05);
    } finally {
      vi.useRealTimers();
    }
  });

  it('continues to earlier transitions on repeated previous skips', async () => {
    const component = (await createWaveform()).componentInstance;
    component.duration.set(60);
    const audio = createAudio({ paused: true, duration: 60, currentTime: 55 });

    await component.skipToCue(audio, 'previous');
    expect(audio.currentTime).toBe(48);
    await component.skipToCue(audio, 'previous');
    expect(audio.currentTime).toBe(28);
    await component.skipToCue(audio, 'previous');
    expect(audio.currentTime).toBe(8);
    expect(component.hasPreviousCue()).toBe(false);
  });

  it('clamps a previous transition near the start to zero', async () => {
    const fixture = await createWaveform();
    fixture.componentRef.setInput('trackMarkers', [{ time: 1, artist: 'A', title: 'B' }]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.duration.set(60);
    const audio = createAudio({ paused: true, duration: 60, currentTime: 5 });

    await component.skipToCue(audio, 'previous');
    expect(audio.currentTime).toBe(0);
    expect(component.currentTime()).toBe(0);
    expect(component.hasPreviousCue()).toBe(false);
  });

  it('shows, hides, and pins cue marker tooltips', async () => {
    const component = (await createWaveform()).componentInstance;
    component.duration.set(60);
    const marker = { ...markers[0], index: 0, x: 200 };

    component.showMarkerTooltip(marker);
    expect(component.activeTooltipMarkers()).toHaveLength(1);
    expect(component.activeTooltipMarkers()[0].marker.title).toBe('Track One');

    component.hideMarkerTooltip();
    expect(component.activeTooltipMarkers()).toEqual([]);

    component.togglePinnedMarker(marker);
    expect(component.activeTooltipMarkers()).toHaveLength(1);
    component.togglePinnedMarker(marker);
    expect(component.activeTooltipMarkers()).toEqual([]);
  });

  it('toggles a cue marker with Enter and Space keys', async () => {
    const component = (await createWaveform()).componentInstance;
    component.duration.set(60);
    const marker = { ...markers[0], index: 0, x: 200 };
    const event = (key: string) =>
      ({
        key,
        preventDefault: vi.fn(),
      }) as unknown as KeyboardEvent;

    const enterEvent = event('Enter');
    component.onMarkerKeydown(enterEvent, marker);
    expect(enterEvent.preventDefault).toHaveBeenCalledOnce();
    expect(component.activeTooltipMarkers()).toHaveLength(1);

    const spaceEvent = event(' ');
    component.onMarkerKeydown(spaceEvent, marker);
    expect(spaceEvent.preventDefault).toHaveBeenCalledOnce();
    expect(component.activeTooltipMarkers()).toEqual([]);
  });
});
