import { BACKENDS, pickBackend } from '../env';

it.each(['lt1', 'prod', 'typo'])('a release build uses production even when the dev target is %s', target => {
  expect(pickBackend(false, target)).toBe(BACKENDS.prod);
});

it('a dev build uses the backend it was told to', () => {
  expect(pickBackend(true, 'lt1')).toBe(BACKENDS.lt1);
  expect(pickBackend(true, 'prod')).toBe(BACKENDS.prod);
});

it('a dev build with an unknown target stops instead of falling back to production', () => {
  expect(() => pickBackend(true, 'typo')).toThrow('Unknown backend');
});
