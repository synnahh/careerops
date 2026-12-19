import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('parses valid env and applies defaults', () => {
    const c = loadConfig({ DATABASE_URL: 'postgresql://u:p@localhost:5432/db' });
    expect(c.PORT).toBe(3000);
    expect(c.NODE_ENV).toBe('development');
  });

  it('fails without echoing secret values', () => {
    expect(() => loadConfig({ DATABASE_URL: 'not-a-url-s3cret' })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: 'not-a-url-s3cret' })).not.toThrow(/s3cret/);
  });
});
