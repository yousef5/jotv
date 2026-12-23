import { describe, it, expect } from 'vitest';
import { videoLink, sameVideo } from './clipboardLink';

describe('copied video links', () => {
  it('recognises video pages', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://youtube.com/shorts/abcdefghijk',
      'https://www.instagram.com/reel/Cxyz123/?igsh=1',
      'https://www.tiktok.com/@someone/video/7300000000000000000',
      'https://vm.tiktok.com/ZMabcdef/',
      'https://www.facebook.com/watch/?v=1234567890',
      'https://www.facebook.com/share/r/1AbCdEf/',
      'https://fb.watch/abc123/',
      'https://x.com/someone/status/1234567890',
      'https://vimeo.com/123456789',
      'https://clips.twitch.tv/SomeClipName',
      'https://example.com/files/trailer.mp4?token=1',
    ]) {
      expect(videoLink(url), url).not.toBeNull();
    }
  });

  it('ignores everything else', () => {
    for (const text of [
      'hello',
      'see https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/',
      'https://www.youtube.com/@channel',
      'https://www.youtube.com/watch',
      'https://www.instagram.com/someone/',
      'https://www.tiktok.com/foryou',
      'https://x.com/someone',
      'https://www.twitch.tv/somechannel',
      'https://github.com/yt-dlp/yt-dlp',
      'https://example.com/stream/live.m3u8',
    ]) {
      expect(videoLink(text), text).toBeNull();
    }
  });

  it('names the site and finds the YouTube thumbnail', () => {
    const l = videoLink('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    expect(l?.site).toBe('YouTube');
    expect(l?.thumbnail).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
    expect(videoLink('https://example.com/a.mp4')?.site).toBe('example.com');
  });

  it('treats the same video as one, whatever the link looks like', () => {
    expect(sameVideo('https://youtu.be/dQw4w9WgXcQ?si=abc', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe(true);
    expect(sameVideo('https://www.instagram.com/reel/Cxyz123/?igsh=1', 'https://instagram.com/reel/Cxyz123')).toBe(true);
    expect(sameVideo('https://www.facebook.com/watch/?v=1', 'https://www.facebook.com/watch/?v=2')).toBe(false);
    expect(sameVideo('https://youtu.be/aaaaaaaaaaa', 'https://youtu.be/bbbbbbbbbbb')).toBe(false);
  });
});
