import {describe, expect, it} from 'vitest';
import {hrefForChatUrl, splitTextWithLinks} from './chatMessageLinks';

describe('hrefForChatUrl', () => {
  it('keeps https urls', () => {
    expect(hrefForChatUrl('https://example.com/path')).toBe('https://example.com/path');
  });

  it('keeps http urls', () => {
    expect(hrefForChatUrl('http://example.com')).toBe('http://example.com/');
  });

  it('prefixes www with https', () => {
    expect(hrefForChatUrl('www.example.com/x')).toBe('https://www.example.com/x');
  });

  it('rejects non-web schemes', () => {
    expect(hrefForChatUrl('javascript:alert(1)')).toBeNull();
    expect(hrefForChatUrl('data:text/html,hi')).toBeNull();
  });
});

describe('splitTextWithLinks', () => {
  it('returns plain text when there is no url', () => {
    expect(splitTextWithLinks('hello there')).toEqual([{type: 'text', value: 'hello there'}]);
  });

  it('splits a bare https link', () => {
    expect(splitTextWithLinks('see https://example.com/now please')).toEqual([
      {type: 'text', value: 'see '},
      {
        type: 'link',
        value: 'https://example.com/now',
        href: 'https://example.com/now',
      },
      {type: 'text', value: ' please'},
    ]);
  });

  it('splits a www link', () => {
    expect(splitTextWithLinks('www.example.com')).toEqual([
      {
        type: 'link',
        value: 'www.example.com',
        href: 'https://www.example.com/',
      },
    ]);
  });

  it('strips trailing punctuation from the link match', () => {
    expect(splitTextWithLinks('go to https://example.com.')).toEqual([
      {type: 'text', value: 'go to '},
      {
        type: 'link',
        value: 'https://example.com',
        href: 'https://example.com/',
      },
      {type: 'text', value: '.'},
    ]);
  });

  it('handles multiple links', () => {
    expect(splitTextWithLinks('a https://a.test and www.b.test end')).toEqual([
      {type: 'text', value: 'a '},
      {type: 'link', value: 'https://a.test', href: 'https://a.test/'},
      {type: 'text', value: ' and '},
      {type: 'link', value: 'www.b.test', href: 'https://www.b.test/'},
      {type: 'text', value: ' end'},
    ]);
  });

  it('linkifies a YouTube shorts url', () => {
    const url = 'https://www.youtube.com/shorts/jhYTSFGuzf0hti';
    expect(splitTextWithLinks(url)).toEqual([
      {type: 'link', value: url, href: url},
    ]);
  });
});
