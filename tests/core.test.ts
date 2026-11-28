import { describe, expect, it } from 'vitest';
import { md5 } from '../src/lib/md5';
import { extractWbiKeyFromUrl, getMixinKey, signParamsWithMixinKey } from '../src/lib/wbi';
import { parseInput } from '../src/lib/parser';
import { parseDurationString, selectBestAudioStream, stripHtmlTags } from '../src/lib/bilibili';
import { cleanTitleForLyric, parseLrc } from '../src/lib/lyrics';
import { parseImportedBackup } from '../src/lib/storage';

describe('MD5 & Bilibili WBI signing', () => {
  it('computes standard RFC 1321 MD5 digests', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
  });

  it('extracts WBI keys and computes mixinKey + signed params', () => {
    const imgKey = extractWbiKeyFromUrl('https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png');
    const subKey = extractWbiKeyFromUrl('https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png');
    expect(imgKey).toBe('7cd084941338484aae1ad9425b84077c');
    expect(subKey).toBe('4932caff0ff746eab6f01bf08b70ac45');

    const mixin = getMixinKey(imgKey + subKey);
    expect(mixin).toBe('ea1db124af3c7062474693fa704f4ff8');

    const signed = signParamsWithMixinKey(
      { foo: '114', bar: '514', baz: 1919810 },
      mixin,
      1702204169,
    );
    expect(signed).toBe(
      'bar=514&baz=1919810&foo=114&wts=1702204169&w_rid=6149fdadf571698ca7e6a567265cd0ee',
    );
  });
});

describe('Smart input parser', () => {
  it('parses BVid and full video URLs', () => {
    expect(parseInput('BV1wr4y1v7TA')).toEqual({ type: 'bvid', bvid: 'BV1wr4y1v7TA' });
    expect(
      parseInput('https://www.bilibili.com/video/BV1BQ4y1X714/?spm_id_from=333.337&p=2'),
    ).toEqual({ type: 'bvid', bvid: 'BV1BQ4y1X714' });
  });

  it('parses av numbers and short links', () => {
    expect(parseInput('av170001')).toEqual({ type: 'aid', aid: '170001' });
    expect(parseInput('https://b23.tv/abc123X')).toEqual({
      type: 'shortlink',
      url: 'https://b23.tv/abc123X',
    });
  });

  it('parses favlist IDs, URLs, series, and seasons', () => {
    expect(parseInput('1303535681')).toEqual({ type: 'fav', mid: '1303535681' });
    expect(
      parseInput('https://space.bilibili.com/12345/favlist?fid=1793186881&ftype=create'),
    ).toEqual({ type: 'fav', mid: '1793186881' });
    expect(
      parseInput('https://space.bilibili.com/12345/lists/67890?type=season'),
    ).toEqual({ type: 'collection', mid: '12345', sid: '67890' });
    expect(
      parseInput('https://space.bilibili.com/12345/lists/67890?type=series'),
    ).toEqual({ type: 'series', mid: '12345', sid: '67890' });
  });

  it('falls back to keyword search for song names / UP names', () => {
    expect(parseInput('七里香 翻唱')).toEqual({ type: 'keyword', keyword: '七里香 翻唱' });
  });
});

describe('Audio stream selection & helpers', () => {
  it('prefers Hi-Res FLAC when available in auto/flac mode', () => {
    const res = selectBestAudioStream(
      {
        dash: {
          flac: {
            display: true,
            audio: {
              id: 30251,
              baseUrl: 'https://upos.bilivideo.com/flac.m4s',
              backupUrl: ['https://upos2.bilivideo.com/flac.m4s'],
              bandwidth: 1411000,
              codecs: 'fLaC',
            },
          },
          audio: [
            {
              id: 30280,
              baseUrl: 'https://upos.bilivideo.com/192k.m4s',
              bandwidth: 192000,
              codecs: 'mp4a.40.2',
            },
            {
              id: 30216,
              baseUrl: 'https://upos.bilivideo.com/64k.m4s',
              bandwidth: 64000,
              codecs: 'mp4a.40.2',
            },
          ],
        },
      },
      'auto',
    );
    expect(res.quality.id).toBe(30251);
    expect(res.quality.isHiRes).toBe(true);
    expect(res.quality.ext).toBe('flac');
    expect(res.urls[0]).toBe('https://upos.bilivideo.com/flac.m4s');
    expect(res.urls).toContain('https://upos.bilivideo.com/192k.m4s');
  });

  it('selects 192K AAC when pref is high even if FLAC exists', () => {
    const res = selectBestAudioStream(
      {
        dash: {
          flac: {
            audio: { id: 30251, baseUrl: 'https://a.com/flac', bandwidth: 1400000, codecs: 'fLaC' },
          },
          audio: [
            { id: 30280, baseUrl: 'https://a.com/192', bandwidth: 192000, codecs: 'mp4a.40.2' },
            { id: 30232, baseUrl: 'https://a.com/132', bandwidth: 132000, codecs: 'mp4a.40.2' },
          ],
        },
      },
      'high',
    );
    expect(res.quality.id).toBe(30280);
    expect(res.quality.ext).toBe('m4a');
  });

  it('strips HTML tags and parses mm:ss duration', () => {
    expect(stripHtmlTags('<em class="keyword">七里香</em> &amp; 晴天')).toBe('七里香 & 晴天');
    expect(parseDurationString('04:35')).toBe(275);
    expect(parseDurationString('1:02:03')).toBe(3723);
  });
});

describe('Lyrics & legacy backup migration', () => {
  it('cleans Bilibili title noise for lyric search', () => {
    expect(cleanTitleForLyric('【翻唱】《打上花火》- 阿梓 (Official Cover)')).toBe('打上花火');
    expect(cleanTitleForLyric('【4K Hi-Res】晴天 (Live现场)')).toBe('晴天');
  });

  it('parses LRC timestamps and pairs translations', () => {
    const lines = parseLrc('[00:12.50][00:25.00]Hello\n[00:15.100]World', '[00:12.52]你好\n[00:15.10]世界');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ timeMs: 12500, text: 'Hello', trans: '你好' });
    expect(lines[1]).toEqual({ timeMs: 15100, text: 'World', trans: '世界' });
    expect(lines[2]).toEqual({ timeMs: 25000, text: 'Hello', trans: undefined });
  });

  it('imports legacy Azusa Player v2 backup JSON', () => {
    const legacy = JSON.stringify({
      MyFavList: ['FavList-1'],
      'FavList-1': {
        info: { id: 'FavList-1', title: '我的最爱' },
        songList: [
          {
            id: '998877',
            bvid: 'BV1wr4y1v7TA',
            name: '测试歌曲',
            singer: '阿梓',
            singerId: 123,
            cover: 'http://i0.hdslb.com/test.jpg',
          },
        ],
      },
      LyricMappings: [{ id: '998877', lrc: '[00:01.00]Test', lrcOffset: -200 }],
    });

    const parsed = parseImportedBackup(legacy);
    expect(parsed.playlists).toHaveLength(1);
    expect(parsed.playlists[0].title).toBe('我的最爱');
    expect(parsed.playlists[0].songs[0].cover).toBe('https://i0.hdslb.com/test.jpg');
    expect(parsed.lyrics['998877'].offsetMs).toBe(-200);
  });
});
