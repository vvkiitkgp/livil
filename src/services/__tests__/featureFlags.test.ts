import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFeatureFlags, flagsAnswer } from '../../../shared/services/featureFlags';
import { FEATURES, type Feature } from '../../../shared/constants/features';

const demo = 'demo' as Feature;

/** Flags whose answers the test hands out one at a time. */
function setup(saved: Record<string, string> = {}) {
  const waiting: ((answer: string[] | null) => void)[] = [];
  const store = new Map(Object.entries(saved));
  const ask = jest.fn(() => new Promise<string[] | null>(resolve => { waiting.push(resolve); }));
  const flags = createFeatureFlags({
    ask,
    load: async key => store.get(key) ?? null,
    save: async (key, value) => { store.set(key, value); },
  });
  const settle = async () => { for (let i = 0; i < 10; i++) { await Promise.resolve(); } };
  const answer = async (value: string[] | null) => { waiting.shift()!(value); await settle(); };
  return { flags, ask, store, answer, settle };
}

describe('feature flags', () => {
  let now = 1_000_000;
  beforeEach(() => { jest.spyOn(Date, 'now').mockImplementation(() => now); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('is off until the server says on, then remembers it for that account', async () => {
    const t = setup();
    const heard = jest.fn();
    t.flags.subscribe(heard);
    void t.flags.setUser('a');
    await t.settle();
    expect(t.flags.isOn(demo)).toBe(false);
    await t.answer(['demo']);
    expect(t.flags.isOn(demo)).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(t.store.get('livil.features.v1.a')).toBe('["demo"]');
  });

  it('keeps the last known answer offline, and drops it when the server says off', async () => {
    const t = setup({ 'livil.features.v1.a': '["demo"]' });
    void t.flags.setUser('a');
    await t.settle();
    expect(t.flags.isOn(demo)).toBe(true);
    await t.answer(null);
    expect(t.flags.isOn(demo)).toBe(true);
    now += 20_000;
    void t.flags.refresh();
    await t.answer([]);
    expect(t.flags.isOn(demo)).toBe(false);
  });

  it('never shows one account the flags of another', async () => {
    const t = setup();
    void t.flags.setUser('tester');
    await t.settle();
    void t.flags.setUser('other');
    await t.settle();
    await t.answer(['demo']); // the tester's, arriving late
    expect(t.flags.isOn(demo)).toBe(false);
    await t.answer([]);
    expect(t.flags.isOn(demo)).toBe(false);
    expect(t.store.has('livil.features.v1.tester')).toBe(false);
  });

  it('is off again after signing out', async () => {
    const t = setup();
    void t.flags.setUser('a');
    await t.answer(['demo']);
    void t.flags.setUser(null);
    expect(t.flags.isOn(demo)).toBe(false);
  });

  it('asks once per five minutes, and sooner after a failure', async () => {
    const t = setup();
    void t.flags.setUser('a');
    void t.flags.refresh();
    expect(t.ask).toHaveBeenCalledTimes(1);
    await t.answer([]);
    now += 60_000;
    void t.flags.refresh();
    expect(t.ask).toHaveBeenCalledTimes(1);
    now += 300_000;
    void t.flags.refresh();
    expect(t.ask).toHaveBeenCalledTimes(2);
    await t.answer(null);
    now += 20_000;
    void t.flags.refresh();
    expect(t.ask).toHaveBeenCalledTimes(3);
  });

  it('survives a damaged saved copy', async () => {
    const t = setup({ 'livil.features.v1.a': '{oops' });
    void t.flags.setUser('a');
    await t.settle();
    expect(t.flags.isOn(demo)).toBe(false);
  });

  it('reads a missing function as off, and any other error as unknown', () => {
    expect(flagsAnswer({ data: null, error: { code: 'PGRST202' } })).toEqual([]);
    expect(flagsAnswer({ data: null, error: { code: '500' } })).toBeNull();
    expect(flagsAnswer({ data: ['a', 1], error: null })).toEqual(['a']);
  });

  it('has a migration, switched off, for every feature in the list', () => {
    const dir = join(__dirname, '../../../supabase/migrations');
    const sql = readdirSync(dir).map(f => readFileSync(join(dir, f), 'utf8')).join('\n');
    const missing = (FEATURES as readonly string[])
      .filter(key => !sql.includes(`insert into public.app_switches (key) values ('${key}')`));
    expect(missing).toEqual([]);
  });
});
