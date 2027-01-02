import { notReadyMessage } from '../photoPicker';

describe('notReadyMessage', () => {
  it('explains an item iOS could not hand over yet', () => {
    const err = Object.assign(new Error('x'), { code: 'E_NOT_READY' });
    expect(notReadyMessage(err)).toContain("That photo isn't ready on your iPhone yet");
    expect(notReadyMessage(err, 'video')).toContain('That video');
  });

  it('leaves every other failure to the caller', () => {
    expect(notReadyMessage(Object.assign(new Error('x'), { code: 'E_PICK' }))).toBeNull();
    expect(notReadyMessage(null)).toBeNull();
  });
});
