import { describe, expect, it } from 'vitest';
import { createEmptyData, ensureGroup, groupName, resolveGroup } from '../src/core';
import { T0, fakeCtx } from './helpers';

describe('resolveGroup', () => {
  it('returns no group for a blank name and leaves the data alone', () => {
    const data = createEmptyData();
    expect(resolveGroup(data, fakeCtx(T0), null)).toEqual({ data, groupId: null });
    expect(resolveGroup(data, fakeCtx(T0), '   ').groupId).toBeNull();
  });

  it('creates an unknown group and reuses a known one', () => {
    const ctx = fakeCtx(T0);
    const first = resolveGroup(createEmptyData(), ctx, 'Home');
    expect(first.data.groups).toHaveLength(1);
    const again = resolveGroup(first.data, ctx, 'home');
    expect(again.data.groups).toHaveLength(1);
    expect(again.groupId).toBe(first.groupId);
  });

  it('agrees with ensureGroup on the id it returns', () => {
    const ctx = fakeCtx(T0);
    const named = ensureGroup(createEmptyData(), ctx, 'Work');
    expect(resolveGroup(named.data, ctx, 'Work').groupId).toBe(named.group.id);
  });
});

describe('groupName', () => {
  it('gives the name of a group, or null for none or an unknown id', () => {
    const named = ensureGroup(createEmptyData(), fakeCtx(T0), 'Home');
    expect(groupName(named.data, named.group.id)).toBe('Home');
    expect(groupName(named.data, null)).toBeNull();
    expect(groupName(named.data, 'missing')).toBeNull();
  });
});
