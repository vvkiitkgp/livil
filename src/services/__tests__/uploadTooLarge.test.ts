/**
 * "Too big" has two sources: the app's own 500 MB check, and a server with a lower limit. The
 * second must not quote the first's number (LT1 refused 147 MB; the app said "over 500 MB").
 */
jest.mock('@react-native-documents/picker', () => ({ keepLocalCopy: jest.fn() }));
jest.mock('../../../lib/supabase', () => ({
  SUPABASE_URL: 'https://example.test',
  SUPABASE_ANON_KEY: 'anon',
  supabase: {},
}));
jest.mock('../network', () => ({ subscribeToNetworkChange: () => () => {} }));

import { __uploadFileUriWithProgressForTest, refusedTooLargeMessage, tooLargeMessage } from '../uploads';

const MB = 1024 * 1024;

describe('too-big messages', () => {
  it("names LT1's own limit and the file's size", () => {
    expect(refusedTooLargeMessage('video', 147 * MB, 'lt1')).toBe(
      'This video is 147 MB, which is too big for the test server (LT1). It takes files up to 50 MB.',
    );
  });

  it('claims no number it does not know on production', () => {
    expect(refusedTooLargeMessage('audio', 147 * MB, 'prod')).toBe(
      'This audio file is 147 MB, which is too big to upload. Try a smaller file.',
    );
    expect(refusedTooLargeMessage('cover', 0, 'prod')).toBe('This image is too big to upload. Try a smaller file.');
  });

  it("keeps 500 MB for the app's own check", () => {
    expect(tooLargeMessage('video')).toContain('500 MB');
  });

  it('reports the size that was sent when storage refuses it', async () => {
    const original = globalThis.XMLHttpRequest;
    class RefusingXHR {
      upload: { onprogress?: (e: object) => void } = {};
      onload?: () => void;
      status = 400;
      responseText = '{"message":"The object exceeded the maximum allowed size"}';
      open() {}
      setRequestHeader() {}
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 147 * MB, total: 147 * MB });
        this.onload?.();
      }
    }
    (globalThis as { XMLHttpRequest: unknown }).XMLHttpRequest = RefusingXHR;
    try {
      const upload = __uploadFileUriWithProgressForTest(
        'u/t/video.mov', 'video', 'file:///v.mov', 'v.mov', 'video/quicktime', 'token', () => {},
      );
      await expect(upload).rejects.toThrow('This video is 147 MB');
    } finally {
      globalThis.XMLHttpRequest = original;
    }
  });
});
